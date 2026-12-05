import { notFound } from "next/navigation";
import EmpleadoForm from "@/components/admin/empleado-form";
import { resolverEmpleado } from "@/lib/empleado-slug";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/require-session";
import { vehiculosParaAsignar } from "@/lib/vehiculos-opciones";
import { apDeEmpleado } from "@/lib/seguros";
import { apVigente, ESTADO_PLANILLA_COLOR, ESTADO_PLANILLA_LABEL } from "@/lib/seguros-calculo";
import { fechaCorta } from "@/lib/vencimientos";
import { Pill } from "@/components/ui/pill";
import CargarAP from "@/app/admin/flota/seguros/cargar-ap";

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
  const [vehiculos, ap] = await Promise.all([vehiculosParaAsignar(emp.id), apDeEmpleado(emp)]);

  const nombre = emp.apellido ? `${emp.apellido}, ${emp.nombre}` : emp.nombre;

  return (
    <PageContainer>
      <PageHeader title="Editar datos de empleado" description={nombre} />
      <EmpleadoForm empleadoId={emp.id} initial={initial} vehiculos={vehiculos} />
      {/* Seguro de accidentes personales (ver /admin/flota/seguros) */}
      <section className="mt-6 space-y-2 rounded-xl border border-navy/8 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-navy">Seguro AP</span>
          {ap.estado === "sin_datos" ? (
            <Pill className={ESTADO_PLANILLA_COLOR.vencido}>Sin AP</Pill>
          ) : (
            <Pill className={ESTADO_PLANILLA_COLOR[ap.estado]}>{ESTADO_PLANILLA_LABEL[ap.estado]}</Pill>
          )}
          {ap.vence && <span className="text-xs text-acero">hasta {fechaCorta(ap.vence)}{ap.compania && ` · ${ap.compania}`}</span>}
        </div>
        <CargarAP choferes={[{ id: emp.id, nombre, sinAP: !apVigente(ap) }]} label={ap.vence ? "Renovar AP" : "Cargar AP"} variant="secondary" />
      </section>
    </PageContainer>
  );
}
