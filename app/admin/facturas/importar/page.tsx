import Link from "next/link";
import FacturasImport from "@/components/admin/facturas-import";

export const dynamic = "force-dynamic";

export default function ImportarFacturasPage() {
  return (
    <div className="p-6 sm:p-8">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1A2E]">Importar facturas</h1>
          <p className="text-[#4A5568] text-sm mt-1">Emitidas desde ARCA y recibidas desde Mis Comprobantes, con conciliación de gastos.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/facturas" className="text-xs border border-gray-200 bg-white text-[#4A5568] px-3 py-2 rounded hover:bg-gray-50">
            ← Facturas
          </Link>
          <Link href="/admin/cuenta-corriente" className="text-xs border border-gray-200 bg-white text-[#4A5568] px-3 py-2 rounded hover:bg-gray-50">
            Cuenta corriente
          </Link>
        </div>
      </div>
      <FacturasImport />
    </div>
  );
}
