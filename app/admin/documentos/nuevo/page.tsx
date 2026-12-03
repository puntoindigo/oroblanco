import { prisma } from "@/lib/prisma";
import DocumentoForm from "@/components/admin/documento-form";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function NuevoDocumentoPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; empleadoId?: string; vehiculoId?: string }>;
}) {
  await requireSession();
  const sp = await searchParams;
  const [empleados, vehiculos] = await Promise.all([
    prisma.empleado.findMany({ where: { activo: true }, select: { id: true, nombre: true, apellido: true }, orderBy: { apellido: "asc" } }),
    prisma.vehiculo.findMany({ where: { activo: true }, select: { id: true, patente: true, tipo: true, modelo: true }, orderBy: { patente: "asc" } }),
  ]);

  return (
    <PageContainer>
      <PageHeader title="Cargar documento" description="Con fecha de vencimiento entra en las alertas de Vencimientos." />
      <DocumentoForm
        empleados={empleados.map((e) => ({ id: e.id, label: `${e.apellido ? `${e.apellido}, ` : ""}${e.nombre}` }))}
        vehiculos={vehiculos.map((v) => ({ id: v.id, label: `${v.patente} · ${v.tipo} ${v.modelo}` }))}
        inicial={{ tipo: sp.tipo, empleadoId: sp.empleadoId, vehiculoId: sp.vehiculoId }}
      />
    </PageContainer>
  );
}
