import Link from "next/link";
import { notFound } from "next/navigation";
import { detalleCuenta, TIPOS_COBRO } from "@/lib/cuenta-corriente";
import { pesos, TramosResumen } from "@/components/admin/cuenta-corriente-tabla";
import CuentaCorrienteCobro from "@/components/admin/cuenta-corriente-cobro";

export const dynamic = "force-dynamic";

export default async function CuentaClientePage({ params }: { params: Promise<{ clienteId: string }> }) {
  const { clienteId } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(clienteId)) notFound();
  const d = await detalleCuenta(clienteId);
  if (!d) notFound();

  return (
    <div className="p-6 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link href="/admin/cuenta-corriente" className="text-xs text-[#4A5568] hover:underline">← Cuenta corriente</Link>
          <h1 className="text-2xl font-bold text-[#0F1A2E] mt-1">{d.cliente.label}</h1>
          <p className="text-[#4A5568] text-sm mt-1">
            {d.cliente.cuit ? `CUIT ${d.cliente.cuit} · ` : ""}Facturado {pesos(d.resumen.facturado)} · Cobrado {pesos(d.resumen.aplicado)}
            {d.resumen.sinAplicar ? ` · ${pesos(d.resumen.sinAplicar)} cobrado sin aplicar` : ""}
          </p>
        </div>
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-wider text-[#4A5568]">Saldo</div>
          <div className={`text-3xl font-bold ${d.resumen.saldo > 0.01 ? "text-[#0F1A2E]" : "text-green-700"}`}>{pesos(d.resumen.saldo)}</div>
        </div>
      </div>

      <TramosResumen tramos={d.resumen.tramos} />

      <CuentaCorrienteCobro
        clienteId={d.cliente.id}
        tipos={TIPOS_COBRO}
        pendientes={d.pendientes.map((p) => ({
          id: p.id, comprobante: p.comprobante, fecha: p.fecha, pendiente: p.pendiente, dias: p.dias, viaje: p.viaje,
        }))}
      />

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wider text-[#4A5568]">
            <tr>
              <th className="px-4 py-3">Fecha</th>
              <th className="px-4 py-3">Movimiento</th>
              <th className="px-4 py-3 text-right">Debe</th>
              <th className="px-4 py-3 text-right">Haber</th>
              <th className="px-4 py-3 text-right">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {d.movimientos.map((m) => (
              <tr key={`${m.tipo}-${m.id}`} className="border-t border-gray-100">
                <td className="px-4 py-2.5 whitespace-nowrap">{new Date(m.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" })}</td>
                <td className="px-4 py-2.5">
                  {m.descripcion}
                  {m.nota && <div className="text-xs text-amber-700">{m.nota}</div>}
                </td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">{m.debe ? pesos(m.debe) : ""}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap text-green-700">{m.haber ? pesos(m.haber) : ""}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap font-medium">{pesos(m.saldo)}</td>
              </tr>
            ))}
            {d.movimientos.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-[#4A5568]">Sin movimientos.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
