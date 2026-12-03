import Link from "next/link";
import { resumenVencimientos, type GrupoVencimiento, type ItemVencimiento } from "@/lib/vencimientos-server";
import { ESTADO_VTO_COLOR, ESTADO_VTO_LABEL, fechaCorta, labelTipo, textoDias } from "@/lib/vencimientos";

export const dynamic = "force-dynamic";

function Semaforo({ g }: { g: GrupoVencimiento }) {
  const color = g.vencidos > 0 ? "bg-red-500" : g.faltan > 0 || g.porVencer > 0 ? "bg-yellow-400" : "bg-green-500";
  return <span className={`inline-block w-2.5 h-2.5 rounded-full ${color}`} />;
}

function linkCarga(g: GrupoVencimiento, tipo: string) {
  const qs = new URLSearchParams({ tipo, [g.entidad === "chofer" ? "empleadoId" : "vehiculoId"]: g.id });
  return `/admin/documentos/nuevo?${qs}`;
}

function Fila({ g, i }: { g: GrupoVencimiento; i: ItemVencimiento }) {
  const badge =
    i.estado === "falta" ? (
      <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-orange-100 text-orange-800">Falta cargar</span>
    ) : (
      <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${ESTADO_VTO_COLOR[i.estado]}`}>{ESTADO_VTO_LABEL[i.estado]}</span>
    );
  return (
    <li className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="w-44 font-medium text-[#0F1A2E]">{labelTipo(i.tipo)}</span>
      {badge}
      {i.vencimiento && (
        <span className="text-xs text-[#4A5568]">
          {fechaCorta(i.vencimiento)} · {textoDias(i.dias)}
        </span>
      )}
      <span className="ml-auto flex gap-3 text-xs">
        {i.url && (
          <a href={i.url} target="_blank" rel="noopener noreferrer" className="text-[#1E3A5F] hover:underline">
            Ver
          </a>
        )}
        {i.estado !== "vigente" && i.estado !== "sin_fecha" && (
          <Link href={linkCarga(g, i.tipo)} className="text-[#1E3A5F] font-semibold hover:underline">
            {i.estado === "falta" ? "Cargar" : "Renovar"}
          </Link>
        )}
      </span>
    </li>
  );
}

function Seccion({ titulo, grupos, vacio }: { titulo: string; grupos: GrupoVencimiento[]; vacio: string }) {
  return (
    <section className="mb-8">
      <h2 className="text-sm font-semibold text-[#4A5568] uppercase tracking-wider mb-3">{titulo}</h2>
      {grupos.length === 0 && <p className="text-sm text-[#4A5568]">{vacio}</p>}
      <div className="space-y-3">
        {grupos.map((g) => (
          <div key={g.id} className="bg-white rounded-xl border border-gray-100 p-5">
            <div className="flex items-center gap-2 mb-2">
              <Semaforo g={g} />
              <p className="font-semibold text-[#0F1A2E]">{g.nombre}</p>
              <span className="text-xs text-[#4A5568]">
                {[g.vencidos && `${g.vencidos} vencido(s)`, g.porVencer && `${g.porVencer} por vencer`, g.faltan && `${g.faltan} sin cargar`]
                  .filter(Boolean)
                  .join(" · ") || "todo al día"}
              </span>
              <Link
                href={`/admin/documentos/nuevo?${g.entidad === "chofer" ? "empleadoId" : "vehiculoId"}=${g.id}`}
                className="ml-auto text-xs text-[#1E3A5F] hover:underline"
              >
                + Documento
              </Link>
            </div>
            <ul className="divide-y divide-gray-50">
              {g.items.map((i) => (
                <Fila key={`${i.tipo}-${i.documentoId ?? "falta"}`} g={g} i={i} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

export default async function VencimientosPage() {
  const r = await resumenVencimientos();
  const peso = (g: GrupoVencimiento) => g.vencidos * 1000 + g.faltan * 100 + g.porVencer;
  const ordenar = (gs: GrupoVencimiento[]) => [...gs].sort((a, b) => peso(b) - peso(a));

  return (
    <div className="p-6 sm:p-8 max-w-4xl">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1A2E]">Vencimientos</h1>
          <p className="text-[#4A5568] text-sm mt-1">
            <span className="text-red-700 font-semibold">{r.vencidos} vencidos</span> ·{" "}
            <span className="text-yellow-800 font-semibold">{r.porVencer} por vencer</span> ·{" "}
            <span className="text-orange-800 font-semibold">{r.faltan} sin cargar</span>
          </p>
        </div>
        <Link href="/admin/documentos/nuevo" className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-4 py-2 rounded hover:bg-[#E8C96A]">
          + Cargar documento
        </Link>
      </div>
      <Seccion titulo="Choferes" grupos={ordenar(r.choferes)} vacio="No hay choferes activos." />
      <Seccion titulo="Vehículos" grupos={ordenar(r.vehiculos)} vacio="No hay vehículos activos." />
    </div>
  );
}
