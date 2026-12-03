import Link from "next/link";
import { resumenVencimientos, type GrupoVencimiento, type ItemVencimiento } from "@/lib/vencimientos-server";
import { ESTADO_VTO_COLOR, ESTADO_VTO_LABEL, fechaCorta, labelTipo, textoDias } from "@/lib/vencimientos";
import { AlarmClock, Upload } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

function Semaforo({ g }: { g: GrupoVencimiento }) {
  const color = g.vencidos > 0 ? "bg-red-500" : g.faltan > 0 || g.porVencer > 0 ? "bg-yellow-400" : "bg-green-500";
  return <span className={`inline-block w-2.5 h-2.5 rounded-full ${color}`} />;
}

function linkCarga(g: GrupoVencimiento, tipo: string) {
  // Los documentos de vehículos se cargan desde la ficha, que lee póliza/VTV/cédula con IA.
  if (g.entidad !== "chofer") return `/admin/vehiculos/${g.id}/editar`;
  const qs = new URLSearchParams({ tipo, [g.entidad === "chofer" ? "empleadoId" : "vehiculoId"]: g.id });
  return `/admin/documentos/nuevo?${qs}`;
}

function Fila({ g, i }: { g: GrupoVencimiento; i: ItemVencimiento }) {
  const badge = i.etiqueta ? (
    <Pill className={i.estado === "vigente" ? ESTADO_VTO_COLOR.vigente : i.estado === "por_vencer" ? ESTADO_VTO_COLOR.por_vencer : "bg-red-100 text-red-700"}>
      {i.etiqueta}
    </Pill>
  ) : i.estado === "falta" ? (
      <Pill className="bg-orange-100 text-orange-800">Falta cargar</Pill>
  ) : (
    <Pill className={ESTADO_VTO_COLOR[i.estado]}>{ESTADO_VTO_LABEL[i.estado]}</Pill>
  );
  return (
    <li className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="w-full sm:w-44 font-medium text-navy">{i.label ?? labelTipo(i.tipo)}</span>
      {badge}
      {i.nota ? (
        <span className="text-xs text-acero">{i.nota}</span>
      ) : i.vencimiento ? (
        <span className="text-xs text-acero">
          {i.label && `${i.nombre} · `}{fechaCorta(i.vencimiento)} · {textoDias(i.dias)}
        </span>
      ) : null}
      <span className="ml-auto flex gap-3 text-xs">
        {i.url && (
          <a href={/^https?:\/\//i.test(i.url) ? i.url : undefined} target="_blank" rel="noopener noreferrer" className="text-navy-light hover:underline">
            Ver
          </a>
        )}
        {i.estado !== "vigente" && i.estado !== "sin_fecha" && (
          <Link
            href={i.href ?? linkCarga(g, i.tipo)}
            className="text-navy-light font-semibold hover:underline"
            {...(i.href?.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {i.tipo === "tpr" || i.tipo.startsWith("tpr-docux") ? "Resolver" : i.estado === "falta" ? "Cargar" : "Renovar"}
          </Link>
        )}
      </span>
    </li>
  );
}

function Seccion({ titulo, grupos, vacio }: { titulo: string; grupos: GrupoVencimiento[]; vacio: string }) {
  return (
    <section className="mb-8">
      <PanelHeader title={titulo} />
      {grupos.length === 0 && <EmptyState icon={AlarmClock} title={vacio} />}
      <div className="space-y-3">
        {grupos.map((g) => (
          <Panel key={g.id}>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <Semaforo g={g} />
              <p className="font-semibold text-navy">{g.nombre}</p>
              <span className="text-xs text-acero">
                {[g.vencidos && `${g.vencidos} vencido(s)`, g.porVencer && `${g.porVencer} por vencer`, g.faltan && `${g.faltan} sin cargar`]
                  .filter(Boolean)
                  .join(" · ") || "todo al día"}
              </span>
              {!g.id.startsWith("docux:") && <Link
                href={g.entidad === "chofer" ? `/admin/documentos/nuevo?empleadoId=${g.id}` : g.entidad === "empresa" ? "/admin/documentos" : `/admin/vehiculos/${g.id}/editar`}
                className="ml-auto text-xs text-navy-light hover:underline"
              >
                + Documento
              </Link>}
            </div>
            <ul className="divide-y divide-gray-50">
              {g.items.map((i) => (
                <Fila key={`${i.tipo}-${i.documentoId ?? "falta"}`} g={g} i={i} />
              ))}
            </ul>
          </Panel>
        ))}
      </div>
    </section>
  );
}

export default async function VencimientosPage() {
  await requireSession();
  const r = await resumenVencimientos();
  const peso = (g: GrupoVencimiento) => g.vencidos * 1000 + g.faltan * 100 + g.porVencer;
  const ordenar = (gs: GrupoVencimiento[]) => [...gs].sort((a, b) => peso(b) - peso(a));

  return (
    <PageContainer className="max-w-4xl">
      <PageHeader
        title="Vencimientos"
        description={
          <>
            <span className="text-red-700 font-semibold">{r.vencidos} vencidos</span> ·{" "}
            <span className="text-yellow-800 font-semibold">{r.porVencer} por vencer</span> ·{" "}
            <span className="text-orange-800 font-semibold">{r.faltan} sin cargar</span>
          </>
        }
        actions={
          <ActionLink href="/admin/documentos">
            <Upload aria-hidden /> Subir documentos
          </ActionLink>
        }
      />
      {r.docuxFecha && (
        <p className="-mt-2 mb-6 text-xs text-acero">
          Los ítems “TPR · …” son lo que figura en DocUX (docs.tpr.com.ar), leído el{" "}
          {new Date(r.docuxFecha).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short" })}.
        </p>
      )}
      <Seccion titulo="Empresa" grupos={[r.empresa]} vacio="" />
      <Seccion titulo="Choferes" grupos={ordenar(r.choferes)} vacio="No hay choferes activos." />
      <Seccion titulo="Vehículos" grupos={ordenar(r.vehiculos)} vacio="No hay vehículos activos." />
    </PageContainer>
  );
}
