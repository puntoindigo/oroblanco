import { prisma } from "@/lib/prisma";
import { fechaAR } from "@/lib/imagen-cliente";
import type { ViajeOpt } from "@/components/admin/eir-upload";

/** Vehículos y empleados (activos + los ya vinculados) para corregir vínculos a mano. */
export async function flotaYPersonal(vehiculoId?: string | null, empleadoId?: string | null) {
  const [vehiculos, empleados] = await Promise.all([
    prisma.vehiculo.findMany({
      where: { OR: [{ activo: true }, ...(vehiculoId ? [{ id: vehiculoId }] : [])] },
      select: { id: true, patente: true, tipo: true, marca: true },
      orderBy: { patente: "asc" },
    }),
    prisma.empleado.findMany({
      where: { OR: [{ activo: true }, ...(empleadoId ? [{ id: empleadoId }] : [])] },
      select: { id: true, nombre: true, apellido: true },
      orderBy: [{ apellido: "asc" }, { nombre: "asc" }],
    }),
  ]);
  return {
    vehiculos: vehiculos.map((v) => ({ id: v.id, label: `${v.patente} · ${v.tipo} ${v.marca}` })),
    empleados: empleados.map((e) => ({ id: e.id, label: [e.apellido, e.nombre].filter(Boolean).join(", ") })),
  };
}

/** Viajes recientes no cancelados, para el selector de "viaje asociado" de un EIR. */
export async function viajesParaEir(incluirId?: string | null): Promise<ViajeOpt[]> {
  const viajes = await prisma.viaje.findMany({
    where: {
      OR: [{ estado: { not: "CANCELADO" }, archivado: false }, ...(incluirId ? [{ id: incluirId }] : [])],
    },
    select: { id: true, fecha: true, createdAt: true, origen: true, destino: true, cliente: true, empresa: true, contenedorNum: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return viajes.map((v) => ({
    id: v.id,
    label: [
      fechaAR(v.fecha ?? v.createdAt, false),
      `${v.origen}→${v.destino}`,
      v.empresa?.trim() || v.cliente,
      v.contenedorNum,
    ]
      .filter(Boolean)
      .join(" · "),
  }));
}
