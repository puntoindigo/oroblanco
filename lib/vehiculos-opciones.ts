import { prisma } from "./prisma";
import type { VehiculoOpcion } from "@/components/admin/empleado-form";

/** Vehículos para asignar a un chofer, con los otros choferes que ya lo tienen asignado. */
export async function vehiculosParaAsignar(excluirEmpleadoId?: string): Promise<VehiculoOpcion[]> {
  const vs = await prisma.vehiculo.findMany({
    select: {
      id: true,
      patente: true,
      marca: true,
      modelo: true,
      activo: true,
      tipo: true,
      choferes: { where: { activo: true }, select: { id: true, nombre: true, apellido: true } },
      choferesAcoplado: { where: { activo: true }, select: { id: true, nombre: true, apellido: true } },
    },
    orderBy: { patente: "asc" },
  });
  return vs.map((v) => ({
    id: v.id,
    patente: v.patente,
    marca: v.marca,
    modelo: v.modelo,
    activo: v.activo,
    tipo: v.tipo,
    choferes: [...v.choferes, ...v.choferesAcoplado].filter((c) => c.id !== excluirEmpleadoId).map((c) => c.apellido || c.nombre),
  }));
}
