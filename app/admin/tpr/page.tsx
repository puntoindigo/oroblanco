import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { fechaAR } from "@/lib/imagen-cliente";
import SyncButton from "./sync-button";

export const dynamic = "force-dynamic";

const ESTADO_COLOR: Record<string, string> = {
  Operando: "bg-blue-100 text-blue-800",
  Programado: "bg-gray-100 text-gray-700",
  Terminado: "bg-green-100 text-green-800",
};

export default async function TprPage({ searchParams }: { searchParams: Promise<{ todos?: string }> }) {
  const { todos } = await searchParams;
  const verTodos = todos === "1";
  // eslint-disable-next-line react-hooks/purity -- server component: se evalúa una vez por request
  const ahora = Date.now();
  const desde = new Date(ahora - 7 * 24 * 3600_000);

  const [buques, ultima] = await Promise.all([
    prisma.buqueTPR.findMany({
      where: verTodos ? undefined : { OR: [{ eta: { gte: desde } }, { eta: null }] },
      orderBy: { eta: "asc" },
      take: 300,
    }),
    prisma.buqueTPR.aggregate({ _max: { updatedAt: true } }),
  ]);

  return (
    <div className="p-6 sm:p-8">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1A2E]">Buques TPR</h1>
          <p className="text-[#4A5568] text-sm mt-1">
            Escalas de Terminal Puerto Rosario · última sincronización:{" "}
            <span className="font-semibold text-[#1E3A5F]">{fechaAR(ultima._max.updatedAt)}</span>
            {" · "}
            <Link href={verTodos ? "/admin/tpr" : "/admin/tpr?todos=1"} className="text-[#1E3A5F] hover:underline">
              {verTodos ? "Ver solo recientes" : "Ver historial completo"}
            </Link>
          </p>
        </div>
        <SyncButton />
      </div>

      <div className="bg-white rounded-xl border border-gray-100 overflow-x-auto">
        {buques.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#4A5568]">
            Todavía no hay escalas guardadas. Tocá <strong>Sincronizar ahora</strong> para traerlas de TPR Online.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-[#4A5568] border-b border-gray-100">
                <th className="px-3 py-3">Escala</th>
                <th className="px-3 py-3">Buque</th>
                <th className="px-3 py-3">Viaje</th>
                <th className="px-3 py-3">Servicio</th>
                <th className="px-3 py-3">ETA</th>
                <th className="px-3 py-3">ETS</th>
                <th className="px-3 py-3">Apertura stacking</th>
                <th className="px-3 py-3">Cierre stacking</th>
                <th className="px-3 py-3">Venc. forzoso</th>
                <th className="px-3 py-3">Estado</th>
              </tr>
            </thead>
            <tbody>
              {buques.map((b) => {
                const msCierre = b.cierreStacking ? b.cierreStacking.getTime() - ahora : null;
                const cierreProximo =
                  b.estado === "Programado" && msCierre != null && msCierre > 0 && msCierre < 48 * 3600_000;
                return (
                  <tr key={b.id} className="border-b border-gray-50 hover:bg-[#F8F8F4] whitespace-nowrap">
                    <td className="px-3 py-2.5 text-[#4A5568]">{b.escala}</td>
                    <td className="px-3 py-2.5 font-semibold text-[#0F1A2E]">{b.nombre}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-[#4A5568]">{b.viaje ?? "—"}</td>
                    <td className="px-3 py-2.5 text-[#4A5568]">{b.servicio ?? "—"}</td>
                    <td className="px-3 py-2.5">{fechaAR(b.eta)}</td>
                    <td className="px-3 py-2.5">{fechaAR(b.ets)}</td>
                    <td className="px-3 py-2.5">{fechaAR(b.aperturaStacking)}</td>
                    <td className={`px-3 py-2.5 ${cierreProximo ? "font-semibold text-red-700 bg-red-50" : ""}`}>
                      {fechaAR(b.cierreStacking)}
                      {cierreProximo && <span className="ml-1 text-[10px]">⚠ &lt;48 h</span>}
                    </td>
                    <td className="px-3 py-2.5">{fechaAR(b.vencimientoForzoso, false)}</td>
                    <td className="px-3 py-2.5">
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${ESTADO_COLOR[b.estado] ?? "bg-gray-100 text-gray-700"}`}>
                        {b.estado}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
