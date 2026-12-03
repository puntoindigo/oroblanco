import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import OperacionesTablero from "@/components/admin/operaciones-tablero";
import OperacionesRentabilidad from "@/components/admin/operaciones-rentabilidad";
import { calcularRentabilidad, PERIODO_LABELS, tarjetasTablero, type Periodo } from "@/lib/rentabilidad";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

const PERIODOS = Object.keys(PERIODO_LABELS) as Periodo[];

export default async function OperacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; periodo?: string; todos?: string }>;
}) {
  await requireSession();
  const sp = await searchParams;
  const tab = sp.tab === "rentabilidad" ? "rentabilidad" : "tablero";
  const periodo: Periodo = PERIODOS.includes(sp.periodo as Periodo) ? (sp.periodo as Periodo) : "mes";
  const todos = sp.todos === "1";

  const tabCls = (activo: boolean) =>
    `-mb-px px-4 py-2 text-sm border-b-2 transition-colors ${
      activo ? "border-oro text-navy font-semibold" : "border-transparent text-acero hover:text-navy"
    }`;

  return (
    <PageContainer>
      <PageHeader title="Operaciones" description="Seguimiento de viajes por estado y rentabilidad." className="mb-4 sm:mb-4" />

      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-navy/10">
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
    </PageContainer>
  );
}
