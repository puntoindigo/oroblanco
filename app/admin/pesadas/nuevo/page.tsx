import PesadaUpload from "@/components/admin/pesada-upload";
import { viajesParaEir } from "../../eirs/viajes-opts";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function NuevaPesadaPage({ searchParams }: { searchParams: Promise<{ viajeId?: string }> }) {
  await requireSession();
  const { viajeId } = await searchParams;
  const viajes = await viajesParaEir(viajeId);
  const viajeIdInicial = viajeId && viajes.some((v) => v.id === viajeId) ? viajeId : undefined;

  return (
    <PageContainer>
      <PageHeader title="Cargar tickets de pesada" description="Subí una foto o un lote: los datos se leen automáticamente con IA." />
      <PesadaUpload viajes={viajes} viajeIdInicial={viajeIdInicial} />
    </PageContainer>
  );
}
