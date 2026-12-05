import { requireSession } from "@/lib/require-session";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import Preguntar from "@/components/admin/preguntar";

export default async function PreguntarPage() {
  await requireSession();
  return (
    <PageContainer className="max-w-2xl">
      <PageHeader title="Preguntar" description="Consultá facturación, deudas, vencimientos y viajes. Solo lectura." />
      <Preguntar />
    </PageContainer>
  );
}
