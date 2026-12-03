import EmpleadoForm from "@/components/admin/empleado-form";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/require-session";
import { vehiculosParaAsignar } from "@/lib/vehiculos-opciones";

export const dynamic = "force-dynamic";

export default async function NuevoEmpleadoPage() {
  await requireSession();
  const vehiculos = await vehiculosParaAsignar();
  return (
    <PageContainer>
      <PageHeader title="Nuevo empleado" description="Datos personales y laborales." />
      <EmpleadoForm vehiculos={vehiculos} />
    </PageContainer>
  );
}
