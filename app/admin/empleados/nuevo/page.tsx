import EmpleadoForm from "@/components/admin/empleado-form";
import { PageContainer, PageHeader } from "@/components/ui/page-header";

export default function NuevoEmpleadoPage() {
  return (
    <PageContainer>
      <PageHeader title="Nuevo empleado" description="Datos personales y laborales." />
      <EmpleadoForm />
    </PageContainer>
  );
}
