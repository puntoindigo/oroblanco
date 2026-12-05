import { redirect } from "next/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import OperacionesTablero from "@/components/admin/operaciones-tablero";
import { tarjetasTablero } from "@/lib/rentabilidad";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function OperacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; periodo?: string; todos?: string }>;
}) {
  await requireSession();
  const sp = await searchParams;
  // La rentabilidad (márgenes) se mudó a Plata → Reportes; los links viejos siguen andando.
  if (sp.tab === "rentabilidad") redirect(`/admin/reportes/rentabilidad${sp.periodo ? `?periodo=${encodeURIComponent(sp.periodo)}` : ""}`);
  const todos = sp.todos === "1";

  return (
    <PageContainer>
      <PageHeader title="Operaciones" description="Seguimiento de viajes por estado." className="mb-4 sm:mb-4" />
      <OperacionesTablero tarjetas={await tarjetasTablero(todos)} incluyeExtra={todos} />
    </PageContainer>
  );
}
