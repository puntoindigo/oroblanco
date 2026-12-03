// Mantenimiento de flota: constantes, semáforo de próximo service y validación. Puro (cliente y servidor);
// las consultas a la base están en lib/mantenimiento.ts.

import { numeroOpcional, parseFechaDia, textoOpcional } from "./liquidacion-calculo";

export const TIPOS_MANTENIMIENTO = {
  service: "Service",
  aceite: "Aceite y filtros",
  cubiertas: "Cubiertas",
  frenos: "Frenos",
  reparacion: "Reparación",
  otro: "Otro",
} as const;
export type TipoMantenimiento = keyof typeof TIPOS_MANTENIMIENTO;

/** Tipo de Gasto con el que se registra cada mantenimiento si se pide "registrar también como gasto". */
export const TIPO_GASTO_DE: Record<TipoMantenimiento, "MANTENIMIENTO" | "NEUMATICOS"> = {
  service: "MANTENIMIENTO",
  aceite: "MANTENIMIENTO",
  cubiertas: "NEUMATICOS",
  frenos: "MANTENIMIENTO",
  reparacion: "MANTENIMIENTO",
  otro: "MANTENIMIENTO",
};

/** Ventanas de alerta: "próximo" si faltan ≤ 15 días o ≤ 1000 km. */
export const ALERTA_DIAS = 15;
export const ALERTA_KM = 1000;
export const KM_MAX = 10_000_000;
/** "" / null → null; entero 0..KM_MAX → número; otro → undefined (inválido). */
export function parseKm(v: unknown): number | null | undefined {
  const s = typeof v === "string" ? v.trim().replace(/\./g, "") : v;
  if (s === "" || s === null || s === undefined) return null;
  const n = typeof s === "string" ? Number(s) : s;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= KM_MAX ? n : undefined;
}

export type EstadoProximo = "vencido" | "proximo" | "ok" | "sin_dato";

export const ESTADO_PROXIMO_LABEL: Record<EstadoProximo, string> = {
  vencido: "Vencido",
  proximo: "Próximo",
  ok: "Al día",
  sin_dato: "Sin próximo",
};
export const ESTADO_PROXIMO_TONE = {
  vencido: "danger",
  proximo: "warning",
  ok: "success",
  sin_dato: "neutral",
} as const;

const DIA = 86_400_000;
const ORDEN: Record<EstadoProximo, number> = { vencido: 0, proximo: 1, ok: 2, sin_dato: 3 };

/** Estado del próximo service según fecha y/o km (gana el peor de los dos). */
export function estadoProximo(
  m: { proximoKm?: number | null; proximaFecha?: Date | string | null },
  kmActual: number | null | undefined,
  ahora: Date = new Date()
): { estado: EstadoProximo; dias: number | null; kmRestantes: number | null } {
  let dias: number | null = null;
  let kmRestantes: number | null = null;
  const estados: EstadoProximo[] = [];

  if (m.proximaFecha) {
    const f = new Date(m.proximaFecha);
    if (!isNaN(f.getTime())) {
      const hoy = Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate());
      const vto = Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate());
      dias = Math.round((vto - hoy) / DIA);
      estados.push(dias < 0 ? "vencido" : dias <= ALERTA_DIAS ? "proximo" : "ok");
    }
  }
  if (m.proximoKm != null && kmActual != null) {
    kmRestantes = m.proximoKm - kmActual;
    estados.push(kmRestantes <= 0 ? "vencido" : kmRestantes <= ALERTA_KM ? "proximo" : "ok");
  } else if (m.proximoKm != null) {
    // Sin odómetro cargado no se puede evaluar el km: no lo damos por "al día".
    estados.push("sin_dato");
  }
  const estado = estados.length ? estados.reduce((a, b) => (ORDEN[b] < ORDEN[a] ? b : a)) : "sin_dato";
  return { estado, dias, kmRestantes };
}

export function peorEstado(estados: EstadoProximo[]): EstadoProximo {
  return estados.reduce<EstadoProximo>((a, b) => (ORDEN[b] < ORDEN[a] ? b : a), "sin_dato");
}

export type ConProximo = {
  id: string;
  tipo: string;
  fecha: Date | string;
  proximoKm: number | null;
  proximaFecha: Date | string | null;
};

/**
 * Próximos pendientes de un vehículo: por cada tipo, el último mantenimiento registrado (si ese último
 * no fija próximo, el tipo no queda pendiente — un service nuevo "cierra" el anterior).
 */
export function pendientesPorTipo<T extends ConProximo>(mantenimientos: T[]): T[] {
  const ultimo = new Map<string, T>();
  for (const m of mantenimientos) {
    const prev = ultimo.get(m.tipo);
    if (!prev || new Date(m.fecha).getTime() > new Date(prev.fecha).getTime()) ultimo.set(m.tipo, m);
  }
  return [...ultimo.values()].filter((m) => m.proximoKm != null || m.proximaFecha != null);
}

export function textoProximo(dias: number | null, kmRestantes: number | null): string {
  const partes: string[] = [];
  if (dias != null) partes.push(dias < 0 ? `venció hace ${-dias} d` : dias === 0 ? "hoy" : `en ${dias} d`);
  if (kmRestantes != null)
    partes.push(
      kmRestantes <= 0
        ? `pasado ${(-kmRestantes).toLocaleString("es-AR")} km`
        : `faltan ${kmRestantes.toLocaleString("es-AR")} km`
    );
  return partes.join(" · ");
}

// ── Validación (servidor)

export type EntradaMantenimiento = {
  vehiculoId: string;
  fecha: Date;
  tipo: TipoMantenimiento;
  km: number | null;
  costo: number | null;
  proveedor: string | null;
  notas: string | null;
  proximoKm: number | null;
  proximaFecha: Date | null;
  registrarGasto: boolean;
};

const esEnteroKm = (n: number | null) => n == null || (Number.isInteger(n) && n >= 0 && n <= KM_MAX);

export function validarEntradaMantenimiento(body: unknown): { error: string } | { ok: EntradaMantenimiento } {
  if (!body || typeof body !== "object") return { error: "Body inválido" };
  const b = body as Record<string, unknown>;
  if (typeof b.vehiculoId !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(b.vehiculoId)) return { error: "Elegí un camión" };
  const fecha = parseFechaDia(b.fecha);
  if (!fecha) return { error: "Fecha inválida" };
  if (typeof b.tipo !== "string" || !(b.tipo in TIPOS_MANTENIMIENTO)) return { error: "Tipo inválido" };
  const km = numeroOpcional(b.km);
  const costo = numeroOpcional(b.costo);
  const proximoKm = numeroOpcional(b.proximoKm);
  if (km === undefined || costo === undefined || proximoKm === undefined) return { error: "Hay números inválidos" };
  if (!esEnteroKm(km) || !esEnteroKm(proximoKm)) return { error: "Los km deben ser enteros positivos" };
  if (costo != null && (costo < 0 || costo > 1_000_000_000)) return { error: "Costo inválido" };
  if (km != null && proximoKm != null && proximoKm <= km) return { error: "El próximo km debe ser mayor al km actual" };
  let proximaFecha: Date | null = null;
  if (b.proximaFecha !== "" && b.proximaFecha != null) {
    proximaFecha = parseFechaDia(b.proximaFecha);
    if (!proximaFecha) return { error: "Próxima fecha inválida" };
    if (proximaFecha <= fecha) return { error: "La próxima fecha debe ser posterior a la del mantenimiento" };
  }
  const proveedor = textoOpcional(b.proveedor, 200);
  const notas = textoOpcional(b.notas, 2000);
  if (proveedor === undefined || notas === undefined) return { error: "Texto inválido o demasiado largo" };
  const registrarGasto = b.registrarGasto === true;
  if (registrarGasto && !(costo != null && costo > 0)) return { error: "Para registrar el gasto cargá el costo" };
  return {
    ok: {
      vehiculoId: b.vehiculoId,
      fecha,
      tipo: b.tipo as TipoMantenimiento,
      km,
      costo,
      proveedor,
      notas,
      proximoKm,
      proximaFecha,
      registrarGasto,
    },
  };
}

export function descripcionGasto(tipo: TipoMantenimiento, proveedor: string | null): string {
  return `${TIPOS_MANTENIMIENTO[tipo]}${proveedor ? ` — ${proveedor}` : ""} (mantenimiento)`;
}
