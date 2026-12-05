import Link from "next/link";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { requireSession } from "@/lib/require-session";
import { datosSeguros } from "@/lib/seguros";
import {
  apVigente,
  contarResumen,
  ESTADO_PLANILLA_COLOR,
  ESTADO_PLANILLA_LABEL,
  textoResumen,
  type Cobertura,
  type EstadoPlanilla,
  type FilaChofer,
  type FilaVehiculo,
} from "@/lib/seguros-calculo";
import { fechaCorta, textoDias } from "@/lib/vencimientos";
import { hrefVehiculo } from "@/lib/vehiculo-url";
import AccionesSeguros from "./acciones";
import CargarAP from "./cargar-ap";

export const dynamic = "force-dynamic";

const pesos = (n: number | null | undefined) => (n != null ? `$ ${n.toLocaleString("es-AR", { maximumFractionDigits: 2 })}` : "");

function Estado({ e }: { e: EstadoPlanilla }) {
  return <Pill className={ESTADO_PLANILLA_COLOR[e]}>{ESTADO_PLANILLA_LABEL[e]}</Pill>;
}

function ProxCuota({ v }: { v: FilaVehiculo }) {
  if (!v.proxCuota) return <span className="text-acero">—</span>;
  return (
    <span className={v.proxCuota.dias < 0 ? "font-semibold text-red-700" : undefined}>
      {fechaCorta(v.proxCuota.vence)}
      {v.proxCuota.monto != null && <span className="text-acero"> · {pesos(v.proxCuota.monto)}</span>}
    </span>
  );
}

function UltimoPago({ v }: { v: FilaVehiculo }) {
  if (!v.ultimoPago) return <span className="text-acero">Sin pagos</span>;
  return (
    <span>
      {fechaCorta(v.ultimoPago.fecha)}
      {v.ultimoPago.monto != null && <span className="text-acero"> · {pesos(v.ultimoPago.monto)}</span>}
    </span>
  );
}

function TarjetaVehiculo({ v }: { v: FilaVehiculo }) {
  return (
    <li>
      <Link href={hrefVehiculo(v.patente)} className="block rounded-xl border border-navy/8 bg-white p-3 active:bg-blanco">
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold text-navy">{v.patente}</span>
          <span className="truncate text-xs text-acero">{v.tipo}</span>
          <span className="ml-auto"><Estado e={v.estado} /></span>
        </div>
        <p className="mt-1 text-xs text-navy">{v.detalle}</p>
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <dt className="text-acero">Compañía</dt>
          <dd className="truncate">{v.compania ?? "—"}{v.poliza && <span className="text-acero"> · {v.poliza}</span>}</dd>
          <dt className="text-acero">Vigencia hasta</dt>
          <dd>{fechaCorta(v.vigenciaHasta)}</dd>
          <dt className="text-acero">Próx. cuota</dt>
          <dd><ProxCuota v={v} /></dd>
          <dt className="text-acero">Último pago</dt>
          <dd><UltimoPago v={v} /></dd>
        </dl>
      </Link>
    </li>
  );
}

function TablaVehiculos({ filas }: { filas: FilaVehiculo[] }) {
  return (
    <Panel padded={false} className="hidden overflow-x-auto md:block">
      <table className="w-full text-sm">
        <thead className="border-b border-navy/8 text-left text-[11px] uppercase tracking-wider text-acero">
          <tr>
            <th className="px-3 py-2 font-semibold">Patente</th>
            <th className="px-3 py-2 font-semibold">Compañía / póliza</th>
            <th className="px-3 py-2 font-semibold">Vigencia</th>
            <th className="px-3 py-2 font-semibold">Próx. cuota</th>
            <th className="px-3 py-2 font-semibold">Último pago</th>
            <th className="px-3 py-2 font-semibold">Estado</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-navy/5">
          {filas.map((v) => (
            <tr key={v.id} className="align-top">
              <td className="px-3 py-2">
                <Link href={hrefVehiculo(v.patente)} className="font-mono font-semibold text-navy hover:underline">{v.patente}</Link>
                <div className="text-xs text-acero">{v.tipo}</div>
              </td>
              <td className="px-3 py-2">
                {v.compania ?? <span className="text-acero">—</span>}
                {v.poliza && <div className="text-xs text-acero">Póliza {v.poliza}</div>}
              </td>
              <td className="px-3 py-2 whitespace-nowrap">
                {v.vigenciaHasta ? (
                  <>
                    {v.vigenciaDesde && <span className="text-acero">{fechaCorta(v.vigenciaDesde)} → </span>}
                    {fechaCorta(v.vigenciaHasta)}
                  </>
                ) : (
                  <span className="text-acero">—</span>
                )}
              </td>
              <td className="px-3 py-2 whitespace-nowrap"><ProxCuota v={v} /></td>
              <td className="px-3 py-2 whitespace-nowrap"><UltimoPago v={v} /></td>
              <td className="px-3 py-2">
                <Estado e={v.estado} />
                <div className="mt-0.5 max-w-56 text-xs text-acero">{v.detalle}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function LineaCobertura({ titulo, c }: { titulo: string; c: Cobertura }) {
  const e: EstadoPlanilla = titulo === "AP" && c.estado === "sin_datos" ? "vencido" : c.estado;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
      <span className="w-8 font-semibold text-navy">{titulo}</span>
      {titulo === "AP" && c.estado === "sin_datos" ? (
        <Pill className={ESTADO_PLANILLA_COLOR.vencido}>Sin AP</Pill>
      ) : (
        <Estado e={e} />
      )}
      <span className="text-acero">
        {c.vence ? `${fechaCorta(c.vence)} · ${textoDias(c.dias)}` : titulo === "ART" ? "No figura en ninguna nómina" : "Sin póliza cargada"}
        {c.compania && ` · ${c.compania}`}
      </span>
    </div>
  );
}

function TarjetaChofer({ c }: { c: FilaChofer }) {
  return (
    <li className="rounded-xl border border-navy/8 bg-white p-3">
      <div className="mb-1.5 flex items-center gap-2">
        <Link href={`/admin/empleados/${c.id}/editar`} className="font-semibold text-navy hover:underline">{c.nombre}</Link>
      </div>
      <div className="space-y-1">
        <LineaCobertura titulo="ART" c={c.art} />
        <LineaCobertura titulo="AP" c={c.ap} />
      </div>
    </li>
  );
}

export default async function SegurosPage() {
  await requireSession();
  const ahora = new Date();
  const { vehiculos, choferes } = await datosSeguros(ahora);
  const r = contarResumen(vehiculos, choferes);
  const sinAP = choferes.filter((c) => !apVigente(c.ap));
  const opcionesAP = choferes.map((c) => ({ id: c.id, nombre: c.nombre, sinAP: !apVigente(c.ap) }));

  return (
    <PageContainer className="max-w-5xl">
      <PageHeader
        title="Seguros"
        description={
          <>
            <span className="font-semibold text-red-700">{r.vencidos} vencidos</span> ·{" "}
            <span className="font-semibold text-yellow-800">{r.porVencer} vencen pronto</span> ·{" "}
            <span className="font-semibold text-gray-600">{r.sinDatos} sin datos</span> ·{" "}
            {vehiculos.length} vehículos
          </>
        }
        actions={<AccionesSeguros resumen={textoResumen(vehiculos, choferes, ahora)} />}
      />

      {sinAP.length > 0 && (
        <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 sm:p-4">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            Choferes sin seguro AP vigente ({sinAP.length})
          </p>
          <p className="mt-1 text-xs">{sinAP.map((c) => c.nombre).join(" · ")}</p>
          <div className="mt-3">
            <CargarAP choferes={opcionesAP} />
          </div>
        </div>
      )}

      <section className="mb-8">
        <PanelHeader title="Vehículos" description="Póliza, cuotas y último pago. Tocá uno para cargar cupones o pagos." />
        {vehiculos.length === 0 ? (
          <EmptyState icon={ShieldCheck} title="No hay vehículos activos." />
        ) : (
          <>
            <ul className="space-y-2 md:hidden">
              {vehiculos.map((v) => <TarjetaVehiculo key={v.id} v={v} />)}
            </ul>
            <TablaVehiculos filas={vehiculos} />
          </>
        )}
      </section>

      <section className="mb-8">
        <PanelHeader
          title="Choferes"
          description="ART y seguro de accidentes personales (AP)."
          action={sinAP.length === 0 && choferes.length > 0 ? <CargarAP choferes={opcionesAP} label="Renovar AP" variant="secondary" /> : undefined}
        />
        {choferes.length === 0 ? (
          <EmptyState icon={ShieldCheck} title="No hay choferes activos." />
        ) : (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {choferes.map((c) => <TarjetaChofer key={c.id} c={c} />)}
          </ul>
        )}
      </section>
    </PageContainer>
  );
}
