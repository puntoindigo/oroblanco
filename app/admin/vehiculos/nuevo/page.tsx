import VehiculoForm from "@/components/admin/vehiculo-form";
import { PageContainer, PageHeader } from "@/components/ui/page-header";

export default function NuevoVehiculoPage() {
  return (
    <PageContainer>
      <PageHeader title="Nuevo vehículo" description="Agregar un vehículo a la flota" />
      <VehiculoForm />
    </PageContainer>
  );
}
