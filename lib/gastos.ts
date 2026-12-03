// Gastos — vínculos que los protegen de edición/borrado (puro: sin Prisma, lo usan API y UI).
import type { Prisma } from "@prisma/client";

/** Relaciones a incluir para saber si un gasto está vinculado (y mostrarlo en la UI). */
export const INCLUDE_VINCULOS_GASTO = {
  liquidacion: { select: { id: true } },
  mantenimiento: { select: { id: true } },
  factura: { select: { id: true } },
  liquidacionAdelanto: { select: { id: true, estado: true } },
} satisfies Prisma.GastoInclude;

/** Include completo para listar gastos en el admin. */
export const INCLUDE_GASTO_LISTA = {
  vehiculo: { select: { patente: true } },
  viaje: { select: { origen: true, destino: true, cliente: true } },
  empleado: { select: { id: true, nombre: true, apellido: true } },
  ...INCLUDE_VINCULOS_GASTO,
} satisfies Prisma.GastoInclude;

export type VinculosGasto = {
  liquidacion?: { id: string } | null;
  mantenimiento?: { id: string } | null;
  factura?: { id: string } | null;
  liquidacionAdelanto?: { id: string; estado: string } | null;
};

/**
 * Motivo por el que el gasto no se puede editar ni borrar desde la pantalla de gastos, o null si está
 * libre. Un gasto de pago de liquidación, de mantenimiento, conciliado con una factura recibida o ya
 * descontado como adelanto en una liquidación se maneja desde ese registro.
 */
export function motivoBloqueoGasto(g: VinculosGasto): string | null {
  if (g.liquidacion) return "Vinculado a una liquidación pagada";
  if (g.factura) return "Conciliado con una factura recibida";
  if (g.mantenimiento) return "Vinculado a un mantenimiento";
  if (g.liquidacionAdelanto)
    return g.liquidacionAdelanto.estado === "pagada"
      ? "Descontado como adelanto en una liquidación pagada"
      : "Descontado como adelanto en una liquidación en borrador (borrá el borrador para liberarlo)";
  return null;
}

/** Etiqueta corta para la tabla. */
export function etiquetaVinculoGasto(g: VinculosGasto): string | null {
  if (g.liquidacion) return "Liquidación";
  if (g.factura) return "Factura";
  if (g.mantenimiento) return "Mantenimiento";
  if (g.liquidacionAdelanto) return "Adelanto liquidado";
  return null;
}
