import { PageContainer, PageHeader } from "@/components/ui/page-header";
import OperacionesRentabilidad from "@/components/admin/operaciones-rentabilidad";
import { calcularRentabilidad, PERIODO_LABELS, type Periodo } from "@/lib/rentabilidad";
import { requirePlata } from "@/lib/permisos";

export const dynamic = "force-dynamic";

const PERIODOS = Object.keys(PERIODO_LABELS) as Periodo[];

/** Rentabilidad por viaje, vehículo y cliente. Estaba en Operaciones; los márgenes solo se ven en Plata. */
export default async function RentabilidadPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  await requirePlata();
  const sp = await searchParams;
  const periodo: Periodo = PERIODOS.includes(sp.periodo as Periodo) ? (sp.periodo as Periodo) : "mes";
  return (
    <PageContainer>
      <PageHeader title="Rentabilidad" description="Ingresos, gastos y margen por viaje, vehículo y cliente." />
      <OperacionesRentabilidad datos={await calcularRentabilidad(periodo)} periodo={periodo} />
    </PageContainer>
  );
}
