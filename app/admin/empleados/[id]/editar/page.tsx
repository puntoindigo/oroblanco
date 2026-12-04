import { notFound } from "next/navigation";
import EmpleadoForm from "@/components/admin/empleado-form";
import { resolverEmpleado } from "@/lib/empleado-slug";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/require-session";
import { vehiculosParaAsignar } from "@/lib/vehiculos-opciones";

export const dynamic = "force-dynamic";

export default async function EditarEmpleadoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id: slug } = await params;
  const emp = await resolverEmpleado(slug);
  if (!emp) notFound();

  const initial = {
    nombre: emp.nombre,
    apellido: emp.apellido ?? "",
    cuit: emp.cuit ?? "",
    categoria: emp.categoria ?? "",
    fechaIngreso: emp.fechaIngreso ? emp.fechaIngreso.toISOString().split("T")[0] : "",
    fechaBaja: emp.fechaBaja ? emp.fechaBaja.toISOString().split("T")[0] : "",
    activo: emp.activo,
    vehiculoId: emp.vehiculoId ?? "",
    acopladoId: emp.acopladoId ?? "",
    cbu: emp.cbu ?? "",
    alias: emp.alias ?? "",
  };
  const vehiculos = await vehiculosParaAsignar(emp.id);

  const nombre = emp.apellido ? `${emp.apellido}, ${emp.nombre}` : emp.nombre;

  return (
    <PageContainer>
      <PageHeader title="Editar datos de empleado" description={nombre} />
      <EmpleadoForm empleadoId={emp.id} initial={initial} vehiculos={vehiculos} />
    </PageContainer>
  );
}
