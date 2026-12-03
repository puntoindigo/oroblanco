import { prisma } from "@/lib/prisma";
import ViajeForm from "@/components/admin/viaje-form";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/require-session";

export default async function NuevoViajePage() {
  await requireSession();
  const vehiculos = await prisma.vehiculo.findMany({
    where: { activo: true },
    select: { id: true, patente: true, marca: true, modelo: true },
    orderBy: { patente: "asc" },
  });

  return (
    <PageContainer>
      <PageHeader title="Nuevo viaje" description="Registrá los datos del flete" />
      <ViajeForm vehiculos={vehiculos} />
    </PageContainer>
  );
}
