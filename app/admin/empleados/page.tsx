import { prisma } from "@/lib/prisma";
import { Plus } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import EmpleadosTable from "@/components/admin/empleados-table";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function EmpleadosPage() {
  await requireSession();
  const rawEmpleados = await prisma.empleado.findMany({
    include: {
      _count: { select: { viajes: true, documentos: true } },
      vehiculo: { select: { id: true, patente: true } },
      acoplado: { select: { id: true, patente: true } },
    },
    orderBy: { apellido: "asc" },
  });

  const empleados = rawEmpleados.map((e) => ({
    ...e,
    fechaIngreso: e.fechaIngreso ? e.fechaIngreso.toISOString() : null,
    fechaBaja: e.fechaBaja ? e.fechaBaja.toISOString() : null,
  }));

  return (
    <PageContainer>
      <PageHeader
        title="Empleados"
        description={`${empleados.filter((e) => e.activo).length} activos · ${empleados.length} total`}
        actions={
          <ActionLink href="/admin/empleados/nuevo">
            <Plus aria-hidden /> Nuevo empleado
          </ActionLink>
        }
      />
      <EmpleadosTable empleados={empleados} />
    </PageContainer>
  );
}
