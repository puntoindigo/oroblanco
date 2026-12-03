import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MOVIMIENTO_EIR_LABELS } from "@/lib/constants";
import { fechaAR } from "@/lib/imagen-cliente";

export const dynamic = "force-dynamic";

export default async function EirsPage({
  searchParams,
}: {
  searchParams: Promise<{ revisado?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const soloSinRevisar = sp.revisado === "false";
  const q = (sp.q ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);

  const where: Prisma.EIRWhereInput = {
    ...(soloSinRevisar && { revisado: false }),
    ...(q && {
      OR: [
        { contenedorNum: { contains: q } },
        { numeroEIR: { contains: q } },
        { booking: { contains: q } },
      ],
    }),
  };

  const [eirs, sinRevisar] = await Promise.all([
    prisma.eIR.findMany({
      where,
      include: {
        viaje: { select: { id: true, origen: true, destino: true } },
        vehiculo: { select: { id: true, patente: true } },
        empleado: { select: { id: true, nombre: true, apellido: true } },
      },
      orderBy: { fecha: "desc" },
      take: 500,
    }),
    prisma.eIR.count({ where: { revisado: false } }),
  ]);

  const filtroCls = (activo: boolean) =>
    `text-xs px-3 py-1.5 rounded border transition-colors ${
      activo ? "bg-[#0F1A2E] text-white border-[#0F1A2E]" : "bg-white text-[#4A5568] border-gray-200 hover:bg-gray-50"
    }`;

  return (
    <div className="p-6 sm:p-8">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1A2E]">EIRs</h1>
          <p className="text-[#4A5568] text-sm mt-1">
            {eirs.length} registros
            {sinRevisar > 0 && (
              <>
                {" · "}
                <Link href="/admin/eirs?revisado=false" className="font-semibold text-amber-700 hover:underline">
                  {sinRevisar} sin revisar
                </Link>
              </>
            )}
          </p>
        </div>
        <Link
          href="/admin/eirs/nuevo"
          className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-4 py-2 rounded hover:bg-[#E8C96A] transition-colors self-start sm:self-auto"
        >
          + Cargar EIR
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={q ? `/admin/eirs?q=${q}` : "/admin/eirs"} className={filtroCls(!soloSinRevisar)}>Todos</Link>
        <Link
          href={`/admin/eirs?revisado=false${q ? `&q=${q}` : ""}`}
          className={filtroCls(soloSinRevisar)}
        >
          Sin revisar
        </Link>
        <form method="get" className="flex gap-2 ml-auto">
          {soloSinRevisar && <input type="hidden" name="revisado" value="false" />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Contenedor, nro o booking"
            className="border border-gray-200 rounded px-3 py-1.5 text-xs focus:outline-none focus:border-[#C9A84C] text-[#0F1A2E] placeholder:text-gray-400"
          />
          <button className="text-xs border border-gray-200 bg-white text-[#4A5568] px-3 py-1.5 rounded hover:bg-gray-50">
            Buscar
          </button>
        </form>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 overflow-x-auto">
        {eirs.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#4A5568]">
            No hay EIRs{q || soloSinRevisar ? " con ese filtro" : " cargados todavía"}.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-[#4A5568] border-b border-gray-100">
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Nro.</th>
                <th className="px-4 py-3">Movimiento</th>
                <th className="px-4 py-3">Contenedor</th>
                <th className="px-4 py-3">Armador / Buque</th>
                <th className="px-4 py-3">Camión / Chofer</th>
                <th className="px-4 py-3">Viaje</th>
                <th className="px-4 py-3">Origen</th>
              </tr>
            </thead>
            <tbody>
              {eirs.map((e) => (
                <tr key={e.id} className="border-b border-gray-50 hover:bg-[#F8F8F4]">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Link href={`/admin/eirs/${e.id}`} className="text-[#1E3A5F] hover:underline">
                      {fechaAR(e.fecha)}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-[#0F1A2E]">{e.numeroEIR ?? "—"}</td>
                  <td className="px-4 py-3 text-[#4A5568]">{MOVIMIENTO_EIR_LABELS[e.movimiento] ?? e.movimiento}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[#0F1A2E]">
                    <Link href={`/admin/eirs/${e.id}`} className="hover:underline">{e.contenedorNum ?? "—"}</Link>
                    {e.tipoContenedor && <span className="ml-1 text-[#4A5568]">{e.tipoContenedor}</span>}
                  </td>
                  <td className="px-4 py-3 text-[#4A5568]">
                    {[e.armador, e.buque].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap">
                    {e.vehiculo ? (
                      <span className="font-mono text-[#0F1A2E]">{e.vehiculo.patente}</span>
                    ) : (
                      <span className="text-gray-400 font-mono">{e.camionPatente ?? "—"}</span>
                    )}
                    <br />
                    {e.empleado ? (
                      <span className="text-[#0F1A2E]">{[e.empleado.apellido, e.empleado.nombre].filter(Boolean).join(", ")}</span>
                    ) : (
                      <span className="text-gray-400">{e.choferNombre ?? "—"}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {e.viaje ? (
                      <Link href={`/admin/viajes/${e.viaje.id}`} className="text-[#1E3A5F] hover:underline">
                        {e.viaje.origen} → {e.viaje.destino}
                      </Link>
                    ) : (
                      <span className="text-gray-400">Sin viaje</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="text-xs text-[#4A5568]">{e.origen === "chofer" ? "Chofer" : "Admin"}</span>
                    {!e.revisado && (
                      <span className="ml-2 text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                        Sin revisar
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
