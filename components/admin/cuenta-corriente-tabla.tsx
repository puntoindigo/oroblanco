import Link from "next/link";
import type { FilaCuenta, Tramo } from "@/lib/cuenta-corriente";
import { Landmark } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls, tdCls } from "@/components/ui/table-shell";

export const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const TRAMO_COLOR: Record<Tramo, string> = {
  "0-30": "text-navy",
  "31-60": "text-amber-700",
  "61-90": "text-orange-700",
  "+90": "text-red-700 font-semibold",
};

export function TramosResumen({ tramos }: { tramos: Record<Tramo, number> }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {(Object.keys(tramos) as Tramo[]).map((t) => (
        <div key={t} className="rounded-xl border border-navy/8 bg-white p-4 shadow-[0_1px_2px_rgba(15,26,46,0.04)]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-acero">{t} días</div>
          <div className={`mt-1 font-heading text-lg font-bold tabular-nums ${TRAMO_COLOR[t]}`}>{pesos(tramos[t])}</div>
        </div>
      ))}
    </div>
  );
}

export default function CuentaCorrienteTabla({ filas }: { filas: FilaCuenta[] }) {
  if (!filas.length) {
    return <EmptyState icon={Landmark} title="Sin saldos" description="No hay clientes con facturas emitidas." />;
  }
  return (
    <TableShell>
      <table className={tableCls}>
        <TableHead
          headers={[
            "Cliente",
            { label: "Saldo", className: "text-right" },
            { label: "0-30", className: "text-right hidden md:table-cell" },
            { label: "31-60", className: "text-right hidden md:table-cell" },
            { label: "61-90", className: "text-right hidden md:table-cell" },
            { label: "+90", className: "text-right hidden md:table-cell" },
            { label: "Sin aplicar", className: "text-right hidden lg:table-cell" },
          ]}
        />
        <tbody className={tbodyCls}>
          {filas.map((f) => (
            <tr key={f.clienteId} className={rowCls()}>
              <td className={tdCls}>
                <Link href={`/admin/cuenta-corriente/${f.clienteId}`} className="font-medium text-navy-light hover:underline">
                  {f.cliente}
                </Link>
                {f.cuit && <div className="font-mono text-xs text-acero">{f.cuit}</div>}
              </td>
              <td className={cn(tdCls, "whitespace-nowrap text-right font-semibold tabular-nums", f.saldo > 0.01 ? "text-navy" : "text-green-700")}>
                {pesos(f.saldo)}
              </td>
              {(["0-30", "31-60", "61-90", "+90"] as Tramo[]).map((t) => (
                <td key={t} className={cn(tdCls, "hidden whitespace-nowrap text-right tabular-nums md:table-cell", f.tramos[t] ? TRAMO_COLOR[t] : "text-gray-300")}>
                  {f.tramos[t] ? pesos(f.tramos[t]) : "—"}
                </td>
              ))}
              <td className={cn(tdCls, "hidden whitespace-nowrap text-right tabular-nums text-acero lg:table-cell")}>
                {f.sinAplicar ? pesos(f.sinAplicar) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableShell>
  );
}
