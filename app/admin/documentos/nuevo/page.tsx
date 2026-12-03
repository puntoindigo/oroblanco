import { prisma } from "@/lib/prisma";
import DocumentoForm from "@/components/admin/documento-form";

export const dynamic = "force-dynamic";

export default async function NuevoDocumentoPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; empleadoId?: string; vehiculoId?: string }>;
}) {
  const sp = await searchParams;
  const [empleados, vehiculos] = await Promise.all([
    prisma.empleado.findMany({ where: { activo: true }, select: { id: true, nombre: true, apellido: true }, orderBy: { apellido: "asc" } }),
    prisma.vehiculo.findMany({ where: { activo: true }, select: { id: true, patente: true, tipo: true, modelo: true }, orderBy: { patente: "asc" } }),
  ]);

  return (
    <div className="p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#0F1A2E]">Cargar documento</h1>
        <p className="text-[#4A5568] text-sm mt-1">Con fecha de vencimiento entra en las alertas de /admin/vencimientos.</p>
      </div>
      <DocumentoForm
        empleados={empleados.map((e) => ({ id: e.id, label: `${e.apellido ? `${e.apellido}, ` : ""}${e.nombre}` }))}
        vehiculos={vehiculos.map((v) => ({ id: v.id, label: `${v.patente} · ${v.tipo} ${v.modelo}` }))}
        inicial={{ tipo: sp.tipo, empleadoId: sp.empleadoId, vehiculoId: sp.vehiculoId }}
      />
    </div>
  );
}
