// Mantenimiento de flota — consultas (solo servidor, usa Prisma). Lo puro está en lib/mantenimiento-calculo.ts.
import { prisma } from "./prisma";
import {
  estadoProximo,
  pendientesPorTipo,
  peorEstado,
  TIPOS_MANTENIMIENTO,
  type EstadoProximo,
  type TipoMantenimiento,
} from "./mantenimiento-calculo";

export type AlertaMantenimiento = {
  mantenimientoId: string;
  vehiculoId: string;
  patente: string;
  tipo: string;
  tipoLabel: string;
  estado: Extract<EstadoProximo, "vencido" | "proximo">;
  proximaFecha: Date | null;
  proximoKm: number | null;
  kmActual: number | null;
  dias: number | null;
  kmRestantes: number | null;
};

/** Últimos mantenimientos por vehículo activo con su estado de próximo service. */
export async function flotaConMantenimiento(ahora: Date = new Date()) {
  const vehiculos = await prisma.vehiculo.findMany({
    where: { activo: true },
    orderBy: { patente: "asc" },
    select: {
      id: true,
      patente: true,
      marca: true,
      modelo: true,
      kmActual: true,
      mantenimientos: {
        orderBy: { fecha: "desc" },
        select: {
          id: true,
          fecha: true,
          tipo: true,
          km: true,
          costo: true,
          proveedor: true,
          notas: true,
          proximoKm: true,
          proximaFecha: true,
          gastoId: true,
        },
      },
    },
  });
  return vehiculos.map((v) => {
    const pendientes = pendientesPorTipo(v.mantenimientos).map((m) => ({
      ...m,
      ...estadoProximo(m, v.kmActual, ahora),
    }));
    return { ...v, pendientes, estado: peorEstado(pendientes.map((p) => p.estado)) };
  });
}

/**
 * Alertas de mantenimiento para el dashboard: services vencidos y próximos (≤ 15 días o ≤ 1000 km).
 * Ordenadas: vencidos primero, después por días restantes.
 */
export async function alertasMantenimiento(ahora: Date = new Date()): Promise<AlertaMantenimiento[]> {
  const flota = await flotaConMantenimiento(ahora);
  const out: AlertaMantenimiento[] = [];
  for (const v of flota) {
    for (const p of v.pendientes) {
      if (p.estado !== "vencido" && p.estado !== "proximo") continue;
      out.push({
        mantenimientoId: p.id,
        vehiculoId: v.id,
        patente: v.patente,
        tipo: p.tipo,
        tipoLabel: TIPOS_MANTENIMIENTO[p.tipo as TipoMantenimiento] ?? p.tipo,
        estado: p.estado,
        proximaFecha: p.proximaFecha,
        proximoKm: p.proximoKm,
        kmActual: v.kmActual,
        dias: p.dias,
        kmRestantes: p.kmRestantes,
      });
    }
  }
  return out.sort(
    (a, b) =>
      (a.estado === "vencido" ? 0 : 1) - (b.estado === "vencido" ? 0 : 1) ||
      (a.dias ?? Number.MAX_SAFE_INTEGER) - (b.dias ?? Number.MAX_SAFE_INTEGER)
  );
}
