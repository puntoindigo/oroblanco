import Link from "next/link";
import { listarCuentas } from "@/lib/cuenta-corriente";
import CuentaCorrienteTabla, { pesos, TramosResumen } from "@/components/admin/cuenta-corriente-tabla";

export const dynamic = "force-dynamic";

export default async function CuentaCorrientePage() {
  const { filas, totales, sinCliente } = await listarCuentas();
  return (
    <div className="p-6 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1A2E]">Cuenta corriente</h1>
          <p className="text-[#4A5568] text-sm mt-1">
            Saldo = facturas emitidas − notas de crédito − cobros aplicados. Total a cobrar: <b>{pesos(totales.saldo)}</b>
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/facturas/importar" className="text-xs border border-gray-200 bg-white text-[#4A5568] px-3 py-2 rounded hover:bg-gray-50">
            Importar facturas
          </Link>
          <Link href="/admin/pagos" className="text-xs border border-gray-200 bg-white text-[#4A5568] px-3 py-2 rounded hover:bg-gray-50">
            Pagos
          </Link>
        </div>
      </div>
      <TramosResumen tramos={totales.tramos} />
      {sinCliente > 0 && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded px-3 py-2">
          {sinCliente} factura(s) emitida(s) no se pudieron asignar a un cliente (sin viaje vinculado ni CUIT que coincida con un cliente).
          Cargá el CUIT en la ficha del cliente para que entren acá.
        </p>
      )}
      <CuentaCorrienteTabla filas={filas} />
    </div>
  );
}
