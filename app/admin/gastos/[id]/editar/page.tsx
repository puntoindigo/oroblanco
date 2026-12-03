import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import GastoForm from "@/components/admin/gasto-form";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/require-session";
import { INCLUDE_GASTO_LISTA, motivoBloqueoGasto } from "@/lib/gastos";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };
const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export default async function EditarGastoPage({ params }: Props) {
  await requireSession();
  const { id } = await params;
  if (!ID_RE.test(id)) notFound();
  const gasto = await prisma.gasto.findUnique({ where: { id }, include: INCLUDE_GASTO_LISTA });
  if (!gasto) notFound();

  const [vehiculos, empleados] = await Promise.all([
    prisma.vehiculo.findMany({ select: { id: true, patente: true, marca: true, modelo: true }, orderBy: { patente: "asc" } }),
    // Activos + el empleado actual del gasto (aunque esté dado de baja), para no perderlo al guardar.
    prisma.empleado.findMany({
      where: { OR: [{ activo: true }, ...(gasto.empleadoId ? [{ id: gasto.empleadoId }] : [])] },
      select: { id: true, nombre: true, apellido: true },
      orderBy: [{ apellido: "asc" }, { nombre: "asc" }],
    }),
  ]);

  return (
    <PageContainer>
      <PageHeader
        title="Editar gasto"
        description={`${gasto.descripcion} · $${gasto.monto.toLocaleString("es-AR")}`}
      />
      <GastoForm
        gastoId={gasto.id}
        bloqueo={motivoBloqueoGasto(gasto)}
        initial={{
          fecha: gasto.fecha.toISOString().slice(0, 10),
          descripcion: gasto.descripcion,
          monto: String(gasto.monto),
          tipo: gasto.tipo,
          nroComprobante: gasto.nroComprobante ?? "",
          vehiculoId: gasto.vehiculoId ?? "",
          empleadoId: gasto.empleadoId ?? "",
        }}
        vehiculos={vehiculos}
        empleados={empleados}
      />
    </PageContainer>
  );
}
