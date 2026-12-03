import { prisma } from "@/lib/prisma";
import DocVehiculoLector from "@/components/admin/doc-vehiculo-lector";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function LeerDocumentoVehiculoPage() {
  await requireSession();
  const vehiculos = await prisma.vehiculo.findMany({
    where: { activo: true },
    select: { id: true, patente: true, marca: true, modelo: true, anio: true, tipo: true, motor: true, chasis: true, ciaSeguro: true },
    orderBy: { patente: "asc" },
  });
  return (
    <PageContainer>
      <PageHeader
        title="Leer documento de vehículo"
        description="Subí la póliza, el recibo del seguro, la VTV o la cédula: se leen los datos, se reconoce el vehículo por el dominio y revisás todo antes de guardar."
      />
      <Panel className="max-w-3xl">
        <DocVehiculoLector vehiculos={vehiculos} />
      </Panel>
    </PageContainer>
  );
}
