import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/require-session";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import ViajeRapido from "@/components/admin/viaje-rapido";

export default async function ViajeRapidoPage() {
  await requireSession();
  const [empleados, vehiculos] = await Promise.all([
    prisma.empleado.findMany({
      select: { id: true, nombre: true, apellido: true, activo: true, vehiculoId: true },
      orderBy: [{ apellido: "asc" }, { nombre: "asc" }],
    }),
    prisma.vehiculo.findMany({
      select: { id: true, patente: true, marca: true, modelo: true, tipo: true, activo: true },
      orderBy: { patente: "asc" },
    }),
  ]);

  return (
    <PageContainer className="max-w-2xl">
      <PageHeader title="Viaje rápido" description="Dictalo o pegá el mensaje de WhatsApp." />
      <ViajeRapido empleados={empleados} vehiculos={vehiculos} />
    </PageContainer>
  );
}
