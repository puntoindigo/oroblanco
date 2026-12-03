import { prisma } from "@/lib/prisma";
import VehiculoForm from "@/components/admin/vehiculo-form";
import DocVehiculoLector from "@/components/admin/doc-vehiculo-lector";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function NuevoVehiculoPage() {
  await requireSession();
  const vehiculos = await prisma.vehiculo.findMany({
    select: { id: true, patente: true, marca: true, modelo: true, anio: true, tipo: true, motor: true, chasis: true, ciaSeguro: true },
    orderBy: { patente: "asc" },
  });
  return (
    <PageContainer>
      <PageHeader title="Nuevo vehículo" description="Agregar un vehículo a la flota" />
      <div className="max-w-2xl space-y-5">
        <Panel>
          <PanelHeader
            title="Crear desde la póliza"
            description="Subí la póliza (o la cédula) y se crea el vehículo con sus datos y el seguro registrado. Si la patente ya existe, se le agrega el documento."
          />
          <DocVehiculoLector vehiculos={vehiculos} modo="nuevo" />
        </Panel>
        <p className="text-center text-xs font-semibold uppercase tracking-wider text-acero">o cargalo a mano</p>
      </div>
      <VehiculoForm />
    </PageContainer>
  );
}
