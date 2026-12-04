import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ShieldCheck, ShieldAlert, ShieldX, UserRound } from "lucide-react";
import { prisma } from "@/lib/prisma";
import VehiculoForm from "@/components/admin/vehiculo-form";
import BorrarVehiculo from "./borrar-vehiculo";
import EstadoTpr from "./estado-tpr";
import CuotasSeguro from "./pago-seguro";
import { hrefVehiculo } from "@/lib/vehiculo-url";
import DocVehiculoLector from "@/components/admin/doc-vehiculo-lector";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { requireSession } from "@/lib/require-session";
import { estadoSeguro, TIPOS_SEGURO } from "@/lib/documento-vehiculo";
import { ultimoSyncDocux } from "@/lib/docux";
import { normalizarPatente } from "@/lib/eir";
import { ESTADO_VTO_COLOR, ESTADO_VTO_LABEL, estadoVencimiento, fechaCorta, labelTipo, OBLIGATORIOS, textoDias } from "@/lib/vencimientos";

type Props = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export default async function EditarVehiculoPage({ params }: Props) {
  await requireSession();
  const { id: param } = await params;
  // La URL lleva la patente (/admin/vehiculos/AA269KT); las direcciones viejas con el id redirigen.
  const clave = decodeURIComponent(param).toUpperCase().replace(/\s/g, "");
  const porPatente = await prisma.vehiculo.findUnique({ where: { patente: clave }, select: { id: true } });
  if (!porPatente) {
    const porId = await prisma.vehiculo.findUnique({ where: { id: param }, select: { patente: true } });
    if (porId) redirect(hrefVehiculo(porId.patente));
    notFound();
  }
  const vehiculo = await prisma.vehiculo.findUnique({
    where: { id: porPatente.id },
    include: {
      documentos: {
        select: { id: true, tipo: true, nombre: true, emisor: true, numero: true, fecha: true, vencimiento: true, archivoUrl: true, url: true, monto: true, createdAt: true },
        orderBy: [{ vencimiento: "desc" }, { createdAt: "desc" }],
      },
      choferes: { select: { id: true, nombre: true, apellido: true, activo: true }, orderBy: { apellido: "asc" } },
      choferesAcoplado: { select: { id: true, nombre: true, apellido: true, activo: true }, orderBy: { apellido: "asc" } },
      eirs: { select: { fecha: true }, orderBy: { fecha: "desc" }, take: 1 },
    },
  });
  if (!vehiculo) notFound();
  const sync = await ultimoSyncDocux();
  const enDocux = sync?.detalle[normalizarPatente(vehiculo.patente) ?? vehiculo.patente] ?? null;
  const { documentos, choferes: tractoristas, choferesAcoplado, eirs, ...datos } = vehiculo;
  const choferes = [...tractoristas, ...choferesAcoplado];
  const seguro = estadoSeguro(documentos, vehiculo.ciaSeguro, vehiculo.seguroPagoHasta);
  const faltan = OBLIGATORIOS.vehiculo.filter((t) => !documentos.some((d) => d.tipo === t));

  const SeguroIcon = seguro.estado === "al_dia" ? ShieldCheck : seguro.estado === "por_vencer" || seguro.estado === "sin_cupones" ? ShieldAlert : ShieldX;
  const seguroCls = {
    al_dia: "border-green-200 bg-green-50 text-green-800",
    por_vencer: "border-amber-200 bg-amber-50 text-amber-800",
    vencido: "border-red-200 bg-red-50 text-red-700",
    sin_seguro: "border-red-200 bg-red-50 text-red-700",
    sin_cupones: "border-amber-200 bg-amber-50 text-amber-800",
    impago: "border-red-200 bg-red-50 text-red-700",
  }[seguro.estado];
  const seguroTxt = {
    al_dia: "Seguro al día",
    por_vencer: "Seguro por vencer",
    vencido: "Seguro vencido",
    sin_seguro: "Sin póliza cargada",
    sin_cupones: "Póliza vigente · faltan los cupones de las cuotas",
    impago: seguro.impagas === 1 ? "Hay una cuota vencida sin pagar" : `Hay ${seguro.impagas} cuotas vencidas sin pagar`,
  }[seguro.estado];

  return (
    <PageContainer>
      <PageHeader
        title="Editar vehículo"
        description={<span className="font-mono">{vehiculo.patente} · {vehiculo.marca} {vehiculo.modelo}</span>}
        actions={<BorrarVehiculo id={vehiculo.id} patente={vehiculo.patente} documentos={documentos.length} />}
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* key: si el lector actualiza el vehículo, el form se rearma con los datos nuevos (no pisa con los viejos). */}
        <VehiculoForm key={[datos.marca, datos.modelo, datos.anio, datos.motor, datos.chasis, datos.ciaSeguro, datos.telepase, datos.telepaseAlta?.toISOString()].join("|")} vehiculo={datos} companiaPoliza={seguro.companiaPoliza} />

        <div className="space-y-5">
          <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${seguroCls}`}>
            <SeguroIcon className="mt-0.5 size-5 shrink-0" aria-hidden />
            <div className="min-w-0 text-sm">
              <p className="font-semibold">{seguroTxt}</p>
              <p className="text-xs opacity-90">
                {seguro.compania ? `Compañía: ${seguro.compania}` : "Compañía sin cargar"}
                {seguro.vence && ` · póliza hasta ${fechaCorta(seguro.vence)} (${textoDias(seguro.dias)})`}
              </p>
              <CuotasSeguro
                vehiculoId={vehiculo.id}
                cuotas={seguro.cuotas}
                pagos={seguro.pagos}
                docs={documentos
                  .filter((d) => TIPOS_SEGURO.includes(d.tipo))
                  .map((d) => ({ id: d.id, tipo: d.tipo, nombre: d.nombre, tieneArchivo: !!d.archivoUrl }))}
              />
              {seguro.companiaPoliza && (
                <p className="mt-1 text-xs font-medium text-amber-800">
                  Ojo: la última póliza/recibo cargado es de {seguro.companiaPoliza}. Corregí la compañía en el
                  formulario o cargá la póliza vigente.
                </p>
              )}
            </div>
          </div>

          <EstadoTpr
            id={vehiculo.id}
            tpr={vehiculo.tpr}
            ultimoEir={eirs[0]?.fecha.toISOString() ?? null}
            docux={sync ? { fecha: sync.fecha, detalle: enDocux?.detalle ?? null, listado: !!enDocux } : null}
          />

          <div className="flex items-start gap-3 rounded-xl border border-navy/10 bg-white px-4 py-3 text-sm">
            <UserRound className="mt-0.5 size-5 shrink-0 text-acero" aria-hidden />
            <div className="min-w-0">
              <p className="font-semibold text-navy">Chofer asignado</p>
              {choferes.length ? (
                <p className="text-xs">
                  {choferes.map((c, i) => (
                    <span key={c.id}>
                      {i > 0 && " · "}
                      <Link href={`/admin/empleados/${c.id}/editar`} className="text-navy-light hover:underline">
                        {c.apellido ? `${c.apellido}, ${c.nombre}` : c.nombre}
                      </Link>
                      {!c.activo && <span className="text-acero"> (inactivo)</span>}
                    </span>
                  ))}
                </p>
              ) : (
                <p className="text-xs text-acero">
                  Ninguno. Se asigna desde la ficha del <Link href="/admin/empleados" className="text-navy-light hover:underline">empleado</Link>.
                </p>
              )}
            </div>
          </div>

          <Panel>
            <PanelHeader
              title="Documentación"
              description={faltan.length ? `Falta cargar: ${faltan.map(labelTipo).join(", ")}` : "Pólizas, recibos, VTV y cédulas de este vehículo."}
            />
            <DocVehiculoLector
              vehiculoId={vehiculo.id}
              vehiculos={[{ id: datos.id, patente: datos.patente, marca: datos.marca, modelo: datos.modelo, anio: datos.anio, tipo: datos.tipo, motor: datos.motor, chasis: datos.chasis, ciaSeguro: datos.ciaSeguro }]}
            />
            {documentos.length > 0 && (
              <ul className="mt-4 divide-y divide-navy/6 border-t border-navy/6">
                {documentos.map((d) => {
                  const v = d.vencimiento ? estadoVencimiento(d.vencimiento, d.tipo) : null;
                  return (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-navy">{d.nombre}</p>
                        <p className="text-[11px] text-acero">
                          {[labelTipo(d.tipo), d.emisor, d.numero && `N° ${d.numero}`].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        {v && (
                          <Pill className={ESTADO_VTO_COLOR[v.estado]} title={textoDias(v.dias)}>
                            {fechaCorta(d.vencimiento)} · {ESTADO_VTO_LABEL[v.estado]}
                          </Pill>
                        )}
                        {d.archivoUrl ? (
                          <a href={`/api/documentos/${d.id}/archivo`} target="_blank" rel="noopener noreferrer" className="text-xs text-navy-light hover:underline">Ver</a>
                        ) : d.url && /^https?:\/\//i.test(d.url) ? (
                          <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-xs text-navy-light hover:underline">Ver</a>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-3 text-xs text-acero">
              También aparecen en <Link href="/admin/documentos" className="text-navy-light hover:underline">Documentos</Link> y{" "}
              <Link href="/admin/vencimientos" className="text-navy-light hover:underline">Vencimientos</Link>.
            </p>
          </Panel>
        </div>
      </div>
    </PageContainer>
  );
}
