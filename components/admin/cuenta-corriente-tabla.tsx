import Link from "next/link";
import type { FilaCuenta, Tramo } from "@/lib/cuenta-corriente";

export const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const TRAMO_COLOR: Record<Tramo, string> = {
  "0-30": "text-[#0F1A2E]",
  "31-60": "text-amber-700",
  "61-90": "text-orange-700",
  "+90": "text-red-700 font-semibold",
};

export function TramosResumen({ tramos }: { tramos: Record<Tramo, number> }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {(Object.keys(tramos) as Tramo[]).map((t) => (
        <div key={t} className="bg-white rounded-xl border border-gray-100 p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#4A5568]">{t} días</div>
          <div className={`text-lg mt-1 ${TRAMO_COLOR[t]}`}>{pesos(tramos[t])}</div>
        </div>
      ))}
    </div>
  );
}

export default function CuentaCorrienteTabla({ filas }: { filas: FilaCuenta[] }) {
  if (!filas.length) {
    return <div className="bg-white rounded-xl border border-gray-100 p-6 text-sm text-[#4A5568]">No hay clientes con facturas emitidas.</div>;
  }
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs uppercase tracking-wider text-[#4A5568]">
          <tr>
            <th className="px-4 py-3">Cliente</th>
            <th className="px-4 py-3 text-right">Saldo</th>
            <th className="px-4 py-3 text-right hidden md:table-cell">0-30</th>
            <th className="px-4 py-3 text-right hidden md:table-cell">31-60</th>
            <th className="px-4 py-3 text-right hidden md:table-cell">61-90</th>
            <th className="px-4 py-3 text-right hidden md:table-cell">+90</th>
            <th className="px-4 py-3 text-right hidden lg:table-cell">Sin aplicar</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clienteId} className="border-t border-gray-100 hover:bg-gray-50">
              <td className="px-4 py-3">
                <Link href={`/admin/cuenta-corriente/${f.clienteId}`} className="font-medium text-[#1E3A5F] hover:underline">
                  {f.cliente}
                </Link>
                {f.cuit && <div className="text-xs text-[#4A5568] font-mono">{f.cuit}</div>}
              </td>
              <td className={`px-4 py-3 text-right whitespace-nowrap font-semibold ${f.saldo > 0.01 ? "text-[#0F1A2E]" : "text-green-700"}`}>
                {pesos(f.saldo)}
              </td>
              {(["0-30", "31-60", "61-90", "+90"] as Tramo[]).map((t) => (
                <td key={t} className={`px-4 py-3 text-right whitespace-nowrap hidden md:table-cell ${f.tramos[t] ? TRAMO_COLOR[t] : "text-gray-300"}`}>
                  {f.tramos[t] ? pesos(f.tramos[t]) : "—"}
                </td>
              ))}
              <td className="px-4 py-3 text-right whitespace-nowrap hidden lg:table-cell text-[#4A5568]">
                {f.sinAplicar ? pesos(f.sinAplicar) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
