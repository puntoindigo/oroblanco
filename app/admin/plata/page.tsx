import { FileBarChart } from "lucide-react";
import { requireSession } from "@/lib/require-session";
import { nombrePeriodo, parsePeriodo } from "@/lib/reportes-calculo";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import ReportesPanorama from "@/components/admin/reportes-panorama";

export const dynamic = "force-dynamic";

/** Plata: cuánto se facturó, cobró, falta cobrar y se gastó en el período (?periodo=, por defecto el mes). */
export default async function PlataPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  await requireSession();
  const periodo = parsePeriodo((await searchParams).periodo);

  return (
    <PageContainer>
      <PageHeader
        title="Plata"
        description={<span className="first-letter:uppercase">{nombrePeriodo(periodo)}</span>}
        actions={
          <ActionLink href="/admin/reportes" variant="secondary" className="hidden sm:inline-flex">
            <FileBarChart aria-hidden /> Reportes para el contador
          </ActionLink>
        }
      />
      <ReportesPanorama periodo={periodo} />
      <ActionLink href="/admin/reportes" variant="ghost" className="sm:hidden">
        <FileBarChart aria-hidden /> Reportes para el contador (IVA, resumen, viajes)
      </ActionLink>
    </PageContainer>
  );
}
