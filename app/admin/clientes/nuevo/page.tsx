import ClienteForm from "@/components/admin/cliente-form";
import { PageContainer, PageHeader } from "@/components/ui/page-header";

export default function NuevoClientePage() {
  return (
    <PageContainer>
      <PageHeader title="Nuevo cliente" description="Cargá los datos de facturación y contacto." />
      <ClienteForm />
    </PageContainer>
  );
}
