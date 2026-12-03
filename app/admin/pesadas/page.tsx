import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fechaAR } from "@/lib/imagen-cliente";

export const dynamic = "force-dynamic";

const kg = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("es-AR")} kg`);

export default async function PesadasPage({
  searchParams,
}: {
  searchParams: Promise<{ revisado?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const soloSinRevisar = sp.revisado === "false";
  const q = (sp.q ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);

  const where: Prisma.TicketPesadaWhereInput = {
    ...(soloSinRevisar && { revisado: false }),
    ...(q && {
      OR: [{ contenedorNum: { contains: q } }, { numeroTicket: { contains: q } }, { camionPatente: { contains: q } }],
    }),
  };

  const [pesadas, sinRevisar] = await Promise.all([
    prisma.ticketPesada.findMany({
      where,
      include: {
        viaje: { select: { id: true, origen: true, destino: true } },
        vehiculo: { select: { patente: true } },
      },
      orderBy: { fecha: "desc" },
      take: 500,
    }),
    prisma.ticketPesada.count({ where: { revisado: false } }),
  ]);

  const filtroCls = (activo: boolean) =>
    `text-xs px-3 py-1.5 rounded border transition-colors ${
      activo ? "bg-[#0F1A2E] text-white border-[#0F1A2E]" : "bg-white text-[#4A5568] border-gray-200 hover:bg-gray-50"
    }`;

  return (
    <div className="p-6 sm:p-8">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1A2E]">Tickets de pesada</h1>
          <p className="text-[#4A5568] text-sm mt-1">
            {pesadas.length} registros
            {sinRevisar > 0 && (
              <>
                {" · "}
                <Link href="/admin/pesadas?revisado=false" className="font-semibold text-amber-700 hover:underline">
                  {sinRevisar} sin revisar
                </Link>
              </>
            )}
          </p>
        </div>
        <Link
          href="/admin/pesadas/nuevo"
          className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-4 py-2 rounded hover:bg-[#E8C96A] transition-colors self-start sm:self-auto"
        >
          + Cargar tickets
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={q ? `/admin/pesadas?q=${q}` : "/admin/pesadas"} className={filtroCls(!soloSinRevisar)}>Todos</Link>
        <Link href={`/admin/pesadas?revisado=false${q ? `&q=${q}` : ""}`} className={filtroCls(soloSinRevisar)}>
          Sin revisar
        </Link>
        <form method="get" className="flex gap-2 ml-auto">
          {soloSinRevisar && <input type="hidden" name="revisado" value="false" />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Contenedor, nro o patente"
            className="border border-gray-200 rounded px-3 py-1.5 text-xs focus:outline-none focus:border-[#C9A84C] text-[#0F1A2E] placeholder:text-gray-400"
          />
          <button className="text-xs border border-gray-200 bg-white text-[#4A5568] px-3 py-1.5 rounded hover:bg-gray-50">
            Buscar
          </button>
        </form>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 overflow-x-auto">
        {pesadas.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#4A5568]">
            No hay tickets{q || soloSinRevisar ? " con ese filtro" : " cargados todavía"}.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-[#4A5568] border-b border-gray-100">
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Nro.</th>
                <th className="px-4 py-3 text-right">Bruto</th>
                <th className="px-4 py-3 text-right">Tara</th>
                <th className="px-4 py-3 text-right">Neto</th>
                <th className="px-4 py-3">Contenedor</th>
                <th className="px-4 py-3">Camión</th>
                <th className="px-4 py-3">Viaje</th>
                <th className="px-4 py-3">Origen</th>
              </tr>
            </thead>
            <tbody>
              {pesadas.map((p) => (
                <tr key={p.id} className="border-b border-gray-50 hover:bg-[#F8F8F4]">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Link href={`/admin/pesadas/${p.id}`} className="text-[#1E3A5F] hover:underline">
                      {fechaAR(p.fecha)}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-[#0F1A2E]">{p.numeroTicket ?? "—"}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">{kg(p.pesoBruto)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap text-[#4A5568]">{kg(p.tara)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap font-semibold text-[#0F1A2E]">{kg(p.pesoNeto)}</td>
                  <td className="px-4 py-3 font-mono text-xs">{p.contenedorNum ?? "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {p.vehiculo ? p.vehiculo.patente : <span className="text-gray-400">{p.camionPatente ?? "—"}</span>}
                  </td>
                  <td className="px-4 py-3">
                    {p.viaje ? (
                      <Link href={`/admin/viajes/${p.viaje.id}`} className="text-[#1E3A5F] hover:underline">
                        {p.viaje.origen} → {p.viaje.destino}
                      </Link>
                    ) : (
                      <span className="text-gray-400">Sin viaje</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="text-xs text-[#4A5568]">{p.origen === "chofer" ? "Chofer" : "Admin"}</span>
                    {!p.revisado && (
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
