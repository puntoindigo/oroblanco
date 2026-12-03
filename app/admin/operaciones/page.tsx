import Link from "next/link";
import OperacionesTablero from "@/components/admin/operaciones-tablero";
import OperacionesRentabilidad from "@/components/admin/operaciones-rentabilidad";
import { calcularRentabilidad, PERIODO_LABELS, tarjetasTablero, type Periodo } from "@/lib/rentabilidad";

export const dynamic = "force-dynamic";

const PERIODOS = Object.keys(PERIODO_LABELS) as Periodo[];

export default async function OperacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; periodo?: string; todos?: string }>;
}) {
  const sp = await searchParams;
  const tab = sp.tab === "rentabilidad" ? "rentabilidad" : "tablero";
  const periodo: Periodo = PERIODOS.includes(sp.periodo as Periodo) ? (sp.periodo as Periodo) : "mes";
  const todos = sp.todos === "1";

  const tabCls = (activo: boolean) =>
    `px-4 py-2 text-sm rounded-t border-b-2 transition-colors ${
      activo ? "border-[#C9A84C] text-[#0F1A2E] font-semibold" : "border-transparent text-[#4A5568] hover:text-[#0F1A2E]"
    }`;

  return (
    <div className="p-6 sm:p-8">
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-[#0F1A2E]">Operaciones</h1>
        <p className="text-[#4A5568] text-sm mt-1">Seguimiento de viajes por estado y rentabilidad.</p>
      </div>

      <div className="flex gap-1 border-b border-gray-200 mb-6">
        <Link href="/admin/operaciones" className={tabCls(tab === "tablero")}>Tablero</Link>
        <Link href={`/admin/operaciones?tab=rentabilidad&periodo=${periodo}`} className={tabCls(tab === "rentabilidad")}>
          Rentabilidad
        </Link>
      </div>

      {tab === "tablero" ? (
        <OperacionesTablero tarjetas={await tarjetasTablero(todos)} incluyeExtra={todos} />
      ) : (
        <OperacionesRentabilidad datos={await calcularRentabilidad(periodo)} periodo={periodo} />
      )}
    </div>
  );
}
