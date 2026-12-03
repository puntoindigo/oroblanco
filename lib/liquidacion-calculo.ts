// Cálculo de liquidaciones de choferes. Puro (sin Prisma ni red): lo usan el servidor (que es la
// fuente de verdad de los montos), la vista previa del cliente y scripts/test-liquidacion.mts.

export const IVA = 0.21;

/** Estados de viaje que se pueden liquidar (el viaje ya se hizo y está documentado). */
export const ESTADOS_LIQUIDABLES = ["EIR_RECIBIDO", "FACTURADO", "COBRADO"] as const;

export type ModoLiquidacion = "por_viaje" | "porcentaje";
export const MODOS_LIQUIDACION: Record<ModoLiquidacion, string> = {
  por_viaje: "Monto fijo por viaje",
  porcentaje: "% del precio neto",
};

export const ESTADOS_LIQUIDACION = { borrador: "Borrador", pagada: "Pagada" } as const;
export type EstadoLiquidacion = keyof typeof ESTADOS_LIQUIDACION;

/** Máximo razonable para montos en ARS (evita overflow / typos de 10 ceros). */
export const MONTO_MAX = 1_000_000_000;
export const MAX_VIAJES = 500;

export type ViajeLiquidable = { id: string; precio: number | null; precioConIva: boolean };

export type ParamsLiquidacion = {
  modo: ModoLiquidacion;
  montoPorViaje?: number | null;
  porcentaje?: number | null;
  adelantos?: number | null;
};

export type ResultadoLiquidacion = {
  detalle: { id: string; precioNeto: number; importe: number }[];
  cantidadViajes: number;
  subtotal: number;
  adelantos: number;
  total: number;
};

export const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Precio sin IVA del viaje (si se cargó con IVA incluido se lo saca). */
export function precioNeto(precio: number | null | undefined, precioConIva: boolean): number {
  if (!precio || !Number.isFinite(precio) || precio <= 0) return 0;
  return redondear(precioConIva ? precio / (1 + IVA) : precio);
}

/** Calcula la liquidación. Lanza Error con mensaje legible si los parámetros son inválidos. */
export function calcularLiquidacion(viajes: ViajeLiquidable[], p: ParamsLiquidacion): ResultadoLiquidacion {
  if (p.modo !== "por_viaje" && p.modo !== "porcentaje") throw new Error("Modo de cálculo inválido");
  const adelantos = p.adelantos ?? 0;
  if (!Number.isFinite(adelantos) || adelantos < 0 || adelantos > MONTO_MAX) throw new Error("Adelantos inválidos");

  let importeDe: (v: ViajeLiquidable) => number;
  if (p.modo === "por_viaje") {
    const m = p.montoPorViaje;
    if (m == null || !Number.isFinite(m) || m < 0 || m > MONTO_MAX) throw new Error("Monto por viaje inválido");
    importeDe = () => redondear(m);
  } else {
    const pct = p.porcentaje;
    if (pct == null || !Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error("Porcentaje inválido (0 a 100)");
    importeDe = (v) => redondear((precioNeto(v.precio, v.precioConIva) * pct) / 100);
  }

  const detalle = viajes.map((v) => ({ id: v.id, precioNeto: precioNeto(v.precio, v.precioConIva), importe: importeDe(v) }));
  const subtotal = redondear(detalle.reduce((s, d) => s + d.importe, 0));
  const ad = redondear(adelantos);
  const total = redondear(subtotal - ad);
  if (total < 0) throw new Error("Los adelantos superan el monto liquidado");
  return { detalle, cantidadViajes: viajes.length, subtotal, adelantos: ad, total };
}

/** Suma de adelantos sugeridos (gastos del empleado aún no descontados), redondeada. */
export function sumarAdelantos(gastos: { monto: number }[]): number {
  return redondear(gastos.reduce((s, g) => s + (Number.isFinite(g.monto) && g.monto > 0 ? g.monto : 0), 0));
}

const pesosAR = (n: number) => `$${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Aviso cuando al pagar el total recalculado con los precios actuales difiere del borrador
 * (p. ej. se corrigió el precio de un viaje después de armarla). null si no cambió.
 */
export function avisoRecalculo(totalBorrador: number, totalNuevo: number): string | null {
  const dif = redondear(totalNuevo - totalBorrador);
  if (Math.abs(dif) < 0.01) return null;
  return (
    `El total cambió al recalcular con los precios actuales de los viajes: ${pesosAR(totalBorrador)} → ${pesosAR(totalNuevo)} ` +
    `(${dif > 0 ? "+" : "−"}${pesosAR(Math.abs(dif))}). Se registró el pago por el nuevo total.`
  );
}

// ── Validación de entradas (servidor)

/** "YYYY-MM-DD" → Date a las 00:00 UTC (así guarda fechas el admin). null si es inválida. */
export function parseFechaDia(s: unknown): Date | null {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const f = new Date(Date.UTC(y, m - 1, d));
  if (f.getUTCFullYear() !== y || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
  if (y < 2000 || y > 2100) return null;
  return f;
}

/** Rango [desde, hastaExclusivo) para filtrar por día completo. */
export function rangoPeriodo(desde: Date, hasta: Date): { gte: Date; lt: Date } {
  return { gte: desde, lt: new Date(hasta.getTime() + 86_400_000) };
}

/** Número desde string/number. "" / null / undefined → null. NaN → undefined (inválido). */
export function numeroOpcional(v: unknown): number | null | undefined {
  if (v === "" || v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

export function textoOpcional(v: unknown, max = 1000): string | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  if (t.length > max) return undefined;
  return t || null;
}

export type EntradaLiquidacion = {
  empleadoId: string;
  desde: Date;
  hasta: Date;
  viajeIds: string[];
  /** Gastos del empleado (adelantos/viáticos) que se marcan como descontados en esta liquidación. */
  adelantoGastoIds: string[];
  params: Required<ParamsLiquidacion>;
  notas: string | null;
};

const esId = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(v);

/** Valida los parámetros de cálculo (modo, monto/%, adelantos). Devuelve error legible o los params. */
export function validarParams(body: Record<string, unknown>): { error: string } | { params: Required<ParamsLiquidacion> } {
  const modo = body.modo;
  if (modo !== "por_viaje" && modo !== "porcentaje") return { error: "Elegí el modo de cálculo" };
  const montoPorViaje = numeroOpcional(body.montoPorViaje);
  const porcentaje = numeroOpcional(body.porcentaje);
  const adelantos = numeroOpcional(body.adelantos);
  if (montoPorViaje === undefined || porcentaje === undefined || adelantos === undefined) return { error: "Hay números inválidos" };
  if (modo === "por_viaje" && (montoPorViaje == null || montoPorViaje < 0 || montoPorViaje > MONTO_MAX))
    return { error: "Monto por viaje inválido" };
  if (modo === "porcentaje" && (porcentaje == null || porcentaje < 0 || porcentaje > 100))
    return { error: "Porcentaje inválido (0 a 100)" };
  if (adelantos != null && (adelantos < 0 || adelantos > MONTO_MAX)) return { error: "Adelantos inválidos" };
  return {
    params: {
      modo,
      montoPorViaje: modo === "por_viaje" ? montoPorViaje : null,
      porcentaje: modo === "porcentaje" ? porcentaje : null,
      adelantos: adelantos ?? 0,
    },
  };
}

/** Valida el body de alta de liquidación. */
export function validarEntradaLiquidacion(body: unknown): { error: string } | { ok: EntradaLiquidacion } {
  if (!body || typeof body !== "object") return { error: "Body inválido" };
  const b = body as Record<string, unknown>;
  if (!esId(b.empleadoId)) return { error: "Elegí un chofer" };
  const desde = parseFechaDia(b.desde);
  const hasta = parseFechaDia(b.hasta);
  if (!desde || !hasta) return { error: "Período inválido" };
  if (hasta < desde) return { error: "La fecha hasta es anterior a desde" };
  if (!Array.isArray(b.viajeIds) || b.viajeIds.length === 0) return { error: "Elegí al menos un viaje" };
  if (b.viajeIds.length > MAX_VIAJES || !b.viajeIds.every(esId)) return { error: "Lista de viajes inválida" };
  const viajeIds = [...new Set(b.viajeIds as string[])];
  const ag = b.adelantoGastoIds ?? [];
  if (!Array.isArray(ag) || ag.length > MAX_VIAJES || !ag.every(esId)) return { error: "Lista de adelantos inválida" };
  const adelantoGastoIds = [...new Set(ag as string[])];
  const p = validarParams(b);
  if ("error" in p) return p;
  const notas = textoOpcional(b.notas, 2000);
  if (notas === undefined) return { error: "Notas inválidas" };
  return { ok: { empleadoId: b.empleadoId, desde, hasta, viajeIds, adelantoGastoIds, params: p.params, notas } };
}

export { esId };
