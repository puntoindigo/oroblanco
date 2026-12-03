import { prisma } from "@/lib/prisma";
import { nombreEmpleado } from "@/lib/liquidaciones";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import NuevaLiquidacionClient from "./nueva-client";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function NuevaLiquidacionPage() {
  await requireSession();
  const empleados = await prisma.empleado.findMany({
    where: { activo: true },
    select: { id: true, nombre: true, apellido: true, legajo: true },
    orderBy: [{ nombre: "asc" }, { apellido: "asc" }],
  });

  return (
    <PageContainer>
      <PageHeader title="Nueva liquidación" description="Elegí chofer y período, seleccioná los viajes y configurá el cálculo." />
      <NuevaLiquidacionClient
        choferes={empleados.map((e) => ({ id: e.id, nombre: nombreEmpleado(e), legajo: e.legajo }))}
      />
    </PageContainer>
  );
}
