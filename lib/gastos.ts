// Gastos — vínculos que los protegen de edición/borrado (puro: sin Prisma, lo usan API y UI).
import type { Prisma } from "@prisma/client";
import { numeroOpcional, parseFechaDia, textoOpcional } from "./liquidacion-calculo";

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

export const TIPOS_GASTO_VALIDOS = [
  "COMBUSTIBLE", "PEAJE", "MANTENIMIENTO", "NEUMATICOS", "SEGURO", "IMPUESTO", "SUELDO", "OTRO",
] as const;
export type TipoGastoValido = (typeof TIPOS_GASTO_VALIDOS)[number];

const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const MONTO_MAX = 10_000_000_000;

export type CambiosGasto = {
  fecha?: Date;
  descripcion?: string;
  monto?: number;
  tipo?: TipoGastoValido;
  nroComprobante?: string | null;
  vehiculoId?: string | null;
  viajeId?: string | null;
  empleadoId?: string | null;
};

/** id opcional: "" / null → null (desvincular); string válido → id; otro → undefined (inválido). */
function idOpcional(v: unknown): string | null | undefined {
  if (v === "" || v === null) return null;
  return typeof v === "string" && ID_RE.test(v) ? v : undefined;
}

/**
 * Valida el body del PATCH de un gasto. Solo se incluyen los campos presentes. La fecha va como
 * YYYY-MM-DD (día, en UTC). Puro: lo usa la API y scripts/test-liquidacion.mts.
 */
export function validarCambiosGasto(body: unknown): { ok: CambiosGasto } | { error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Body inválido" };
  const b = body as Record<string, unknown>;
  const out: CambiosGasto = {};

  if (b.fecha !== undefined) {
    const f = parseFechaDia(b.fecha);
    if (!f) return { error: "Fecha inválida (usá AAAA-MM-DD, entre 2000 y 2100)" };
    out.fecha = f;
  }
  if (b.descripcion !== undefined) {
    const d = textoOpcional(b.descripcion, 500);
    if (!d) return { error: "La descripción es obligatoria (hasta 500 caracteres)" };
    out.descripcion = d;
  }
  if (b.monto !== undefined) {
    const m = numeroOpcional(b.monto);
    if (m == null || m <= 0 || m > MONTO_MAX) return { error: "Monto inválido: tiene que ser un número mayor a 0" };
    out.monto = Math.round(m * 100) / 100;
  }
  if (b.tipo !== undefined) {
    if (typeof b.tipo !== "string" || !(TIPOS_GASTO_VALIDOS as readonly string[]).includes(b.tipo)) {
      return { error: "Tipo de gasto inválido" };
    }
    out.tipo = b.tipo as TipoGastoValido;
  }
  if (b.nroComprobante !== undefined) {
    const n = b.nroComprobante === "" ? null : textoOpcional(b.nroComprobante, 100);
    if (n === undefined) return { error: "Nro. de comprobante inválido" };
    out.nroComprobante = n;
  }
  for (const campo of ["vehiculoId", "viajeId", "empleadoId"] as const) {
    if (b[campo] === undefined) continue;
    const id = idOpcional(b[campo]);
    if (id === undefined) {
      return { error: campo === "vehiculoId" ? "Vehículo inválido" : campo === "viajeId" ? "Viaje inválido" : "Empleado inválido" };
    }
    out[campo] = id;
  }
  return { ok: out };
}
