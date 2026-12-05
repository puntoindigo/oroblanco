// Cálculos puros de la sección Reportes (sin Prisma): mes, CSV seguro, Libro IVA y resumen mensual.
// Testeados en scripts/test-reportes.mts. Las consultas a la base están en lib/reportes.ts.
//
// Fechas: facturas, gastos, pagos, mantenimientos, liquidaciones y viajes guardan la fecha como día
// calendario a las 00:00 UTC (ver fechaComprobante / parseFechaDia / viaje-form). Por eso el mes se filtra
// en UTC: [1° del mes 00:00 UTC, 1° del mes siguiente 00:00 UTC).

import { esNotaCreditoTipo } from "./cuenta-corriente-calculo";

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ── Mes ─────────────────────────────────────────────────────────────────────

export type Mes = { y: number; m: number; clave: string }; // m: 1..12, clave "YYYY-MM"

/** "YYYY-MM" válido (año 2000–2100) → Mes; cualquier otra cosa → null. */
export function parseMes(v: unknown): Mes | null {
  if (typeof v !== "string") return null;
  const r = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(v);
  if (!r) return null;
  const y = Number(r[1]);
  const m = Number(r[2]);
  if (y < 2000 || y > 2100) return null;
  return { y, m, clave: v };
}

function mesDe(y: number, m: number): Mes {
  const d = new Date(Date.UTC(y, m - 1, 1));
  const yy = d.getUTCFullYear();
  const mm = d.getUTCMonth() + 1;
  return { y: yy, m: mm, clave: `${yy}-${String(mm).padStart(2, "0")}` };
}

/** Mes calendario actual en hora argentina (UTC-3). */
export function mesActual(ahora = new Date()): Mes {
  const ar = new Date(ahora.getTime() - 3 * 3600_000);
  return mesDe(ar.getUTCFullYear(), ar.getUTCMonth() + 1);
}

export const mesAnterior = (x: Mes): Mes => mesDe(x.y, x.m - 1);
export const mesSiguiente = (x: Mes): Mes => mesDe(x.y, x.m + 1);

/** Rango [gte, lt) del mes, para filtrar fechas guardadas como día 00:00 UTC. */
export function rangoMes(x: Mes): { gte: Date; lt: Date } {
  return { gte: new Date(Date.UTC(x.y, x.m - 1, 1)), lt: new Date(Date.UTC(x.y, x.m, 1)) };
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "noviembre 2026". */
export function nombreMes(x: Mes): string {
  return `${MESES[x.m - 1]} ${x.y}`;
}

// ── CSV (Excel en castellano: `;`, coma decimal, UTF-8 con BOM) ─────────────

export type Celda = string | number | null | undefined;

/** Número con coma decimal y 2 decimales, sin separador de miles: -1234.5 → "-1234,50". */
export function numeroCsv(n: number): string {
  if (!Number.isFinite(n)) return "";
  return r2(n).toFixed(2).replace(".", ",");
}

/** dd/mm/aaaa de una fecha guardada como día 00:00 UTC. */
export function fechaCsv(d: Date | null | undefined): string {
  if (!d) return "";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

/**
 * Texto a prueba de inyección de fórmulas: si empieza con = + - @ tab o CR se le antepone `'`.
 * Los números se formatean aparte (numeroCsv) y no pasan por acá, así un negativo sigue siendo número.
 */
export function textoSeguro(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** Una celda: número → coma decimal; texto → anti-fórmula. Siempre entre comillas, con "" escapadas. */
export function celdaCsv(v: Celda): string {
  const s = v == null ? "" : typeof v === "number" ? numeroCsv(v) : textoSeguro(String(v));
  return `"${s.replace(/"/g, '""')}"`;
}

export const BOM = "﻿";

/** Archivo CSV completo: BOM + encabezado + filas, separador `;`, fin de línea CRLF. */
export function armarCsv(encabezado: string[], filas: Celda[][]): string {
  const lineas = [encabezado, ...filas].map((f) => f.map(celdaCsv).join(";"));
  return BOM + lineas.join("\r\n") + "\r\n";
}

// ── Libro IVA ───────────────────────────────────────────────────────────────

export type LibroIva = "ventas" | "compras";
export const MOVIMIENTO_LIBRO: Record<LibroIva, "emitida" | "recibida"> = { ventas: "emitida", compras: "recibida" };

export type FacturaIva = {
  id: string;
  fecha: Date;
  tipo: string;
  puntoVenta: string;
  numero: string;
  cuit: string;
  razonSocial: string;
  montoNeto: number;
  iva: number;
  otrosTributos: number;
  total: number;
  arcaAmbiente: string | null;
};

export type FilaIva = Omit<FacturaIva, "arcaAmbiente"> & { comprobante: string; notaCredito: boolean };
export type TotalesIva = { neto: number; iva: number; otros: number; total: number; cantidad: number };

/** Comprobantes de homologación (prueba ARCA): no van a ningún libro ni total. */
export function esHomologacion(f: { arcaAmbiente: string | null }): boolean {
  return (f.arcaAmbiente ?? "").trim().toLowerCase() === "homologacion";
}

/** "00003-00000123" (si son numéricos se completan con ceros, como en ARCA). */
export function comprobanteLabel(pv: string, numero: string): string {
  const pad = (s: string, n: number) => (/^\d+$/.test(s.trim()) ? s.trim().padStart(n, "0") : s.trim());
  return `${pad(pv, 5)}-${pad(numero, 8)}`;
}

/** Fila del libro con signo: las notas de crédito restan (sus importes quedan negativos). */
export function filaIva(f: FacturaIva): FilaIva {
  const nc = esNotaCreditoTipo(f.tipo);
  const s = (n: number) => r2(nc ? -Math.abs(n) : n);
  return {
    id: f.id,
    fecha: f.fecha,
    tipo: f.tipo,
    puntoVenta: f.puntoVenta,
    numero: f.numero,
    comprobante: comprobanteLabel(f.puntoVenta, f.numero),
    cuit: f.cuit,
    razonSocial: f.razonSocial,
    montoNeto: s(f.montoNeto),
    iva: s(f.iva),
    otrosTributos: s(f.otrosTributos),
    total: s(f.total),
    notaCredito: nc,
  };
}

/** Filas ordenadas (fecha, tipo, comprobante) sin homologación, y sus totales con signo. */
export function armarLibroIva(facturas: FacturaIva[]): { filas: FilaIva[]; totales: TotalesIva } {
  const filas = facturas
    .filter((f) => !esHomologacion(f))
    .map(filaIva)
    .sort(
      (a, b) =>
        a.fecha.getTime() - b.fecha.getTime() || a.tipo.localeCompare(b.tipo) || a.comprobante.localeCompare(b.comprobante)
    );
  const totales = filas.reduce(
    (t, f) => ({
      neto: r2(t.neto + f.montoNeto),
      iva: r2(t.iva + f.iva),
      otros: r2(t.otros + f.otrosTributos),
      total: r2(t.total + f.total),
      cantidad: t.cantidad + 1,
    }),
    { neto: 0, iva: 0, otros: 0, total: 0, cantidad: 0 } as TotalesIva
  );
  return { filas, totales };
}

/**
 * Posición de IVA del mes: débito fiscal (IVA ventas) − crédito fiscal (IVA compras).
 * Saldo técnico > 0 = a pagar; < 0 = saldo a favor. No contempla retenciones/percepciones ni saldos anteriores.
 */
export function posicionIva(ventas: TotalesIva, compras: TotalesIva) {
  const debitoFiscal = r2(ventas.iva);
  const creditoFiscal = r2(compras.iva);
  return { debitoFiscal, creditoFiscal, saldoTecnico: r2(debitoFiscal - creditoFiscal) };
}

export const ENCABEZADO_LIBRO_IVA = ["Fecha", "Tipo", "PV-Número", "CUIT", "Razón social", "Neto gravado", "IVA", "Otros tributos", "Total"];

export function csvLibroIva(libro: { filas: FilaIva[]; totales: TotalesIva }): string {
  const filas: Celda[][] = libro.filas.map((f) => [
    fechaCsv(f.fecha), f.tipo, f.comprobante, f.cuit, f.razonSocial, f.montoNeto, f.iva, f.otrosTributos, f.total,
  ]);
  const t = libro.totales;
  filas.push(["", "", "", "", `TOTAL (${t.cantidad} comprobantes)`, t.neto, t.iva, t.otros, t.total]);
  return armarCsv(ENCABEZADO_LIBRO_IVA, filas);
}

// ── Resumen mensual de gestión ──────────────────────────────────────────────

/** Neto de una factura: el cargado, o total − IVA − otros si vino sin neto (p. ej. importada solo con total). */
export function netoFactura(f: { montoNeto: number; iva: number; otrosTributos: number; total: number }): number {
  return f.montoNeto || f.total - f.iva - f.otrosTributos;
}

/** Facturado del mes (emitidas, sin homologación, NC restan): neto y total. */
export function facturadoMes(facturas: FacturaIva[]): { neto: number; total: number; cantidad: number } {
  let neto = 0;
  let total = 0;
  let cantidad = 0;
  for (const f of facturas) {
    if (esHomologacion(f)) continue;
    const signo = esNotaCreditoTipo(f.tipo) ? -1 : 1;
    neto += signo * Math.abs(netoFactura(f));
    total += signo * Math.abs(f.total);
    cantidad++;
  }
  return { neto: r2(neto), total: r2(total), cantidad };
}

/** Cantidad de viajes por estado, en el orden dado (incluye los estados con 0). */
export function viajesPorEstado(viajes: { estado: string }[], orden: readonly string[]): { estado: string; cantidad: number }[] {
  const c = new Map<string, number>();
  for (const v of viajes) c.set(v.estado, (c.get(v.estado) ?? 0) + 1);
  const out = orden.map((estado) => ({ estado, cantidad: c.get(estado) ?? 0 }));
  for (const [estado, cantidad] of c) if (!orden.includes(estado)) out.push({ estado, cantidad });
  return out;
}

export type GastoCategoria = { tipo: string; monto: number; cantidad: number };

/** Gastos agrupados por tipo, de mayor a menor monto. */
export function gastosPorCategoria(gastos: { tipo: string; monto: number }[]): GastoCategoria[] {
  const m = new Map<string, GastoCategoria>();
  for (const g of gastos) {
    const f = m.get(g.tipo) ?? { tipo: g.tipo, monto: 0, cantidad: 0 };
    f.monto = r2(f.monto + g.monto);
    f.cantidad++;
    m.set(g.tipo, f);
  }
  return [...m.values()].sort((a, b) => b.monto - a.monto);
}

/**
 * Margen del mes = facturado neto − gastos − lo que no está registrado como gasto.
 * Una liquidación pagada genera un gasto SUELDO y un mantenimiento puede tener su gasto vinculado:
 * esos ya están en `gastos`, así que solo se suman los que no tienen gasto (gastoId null) para no contar dos veces.
 */
export function calcularMargen(p: {
  facturadoNeto: number;
  gastos: number;
  liquidaciones: { total: number; gastoId: string | null }[];
  mantenimientos: { costo: number | null; gastoId: string | null }[];
}) {
  const liqSinGasto = r2(p.liquidaciones.filter((l) => !l.gastoId).reduce((s, l) => s + l.total, 0));
  const mantSinGasto = r2(p.mantenimientos.filter((x) => !x.gastoId).reduce((s, x) => s + (x.costo ?? 0), 0));
  const egresos = r2(p.gastos + liqSinGasto + mantSinGasto);
  const margen = r2(p.facturadoNeto - egresos);
  const margenPct = p.facturadoNeto > 0 ? r2((margen / p.facturadoNeto) * 100) : null;
  return { egresos, liqSinGasto, mantSinGasto, margen, margenPct };
}

export type TopCliente = { clave: string; nombre: string; cuit: string; total: number; neto: number; comprobantes: number };

/** Clientes con más facturado (emitidas del mes, NC restan, sin homologación), agrupados por CUIT. */
export function topClientes(facturas: FacturaIva[], n = 10): TopCliente[] {
  const m = new Map<string, TopCliente>();
  for (const f of facturas) {
    if (esHomologacion(f)) continue;
    const cuit = f.cuit.replace(/\D/g, "");
    const clave = cuit || `rs:${f.razonSocial.trim().toLowerCase()}`;
    const signo = esNotaCreditoTipo(f.tipo) ? -1 : 1;
    const t = m.get(clave) ?? { clave, nombre: f.razonSocial.trim(), cuit: f.cuit, total: 0, neto: 0, comprobantes: 0 };
    t.total = r2(t.total + signo * Math.abs(f.total));
    t.neto = r2(t.neto + signo * Math.abs(netoFactura(f)));
    t.comprobantes++;
    if (!t.nombre && f.razonSocial.trim()) t.nombre = f.razonSocial.trim();
    m.set(clave, t);
  }
  return [...m.values()].sort((a, b) => b.total - a.total).slice(0, n);
}

// ── Export de viajes ────────────────────────────────────────────────────────

export type ViajeExport = {
  fecha: Date | null;
  estado: string;
  cliente: string;
  cuitCliente: string | null;
  origen: string;
  destino: string;
  tipoCarga: string;
  contenedorNum: string | null;
  tipoContenedor: string | null;
  booking: string | null;
  armador: string | null;
  chofer: string | null;
  vehiculo: string | null;
  precio: number | null;
  precioConIva: boolean;
  nroRemito: string | null;
  facturas: string[];
};

export const ENCABEZADO_VIAJES = [
  "Fecha", "Estado", "Cliente", "CUIT cliente", "Origen", "Destino", "Tipo de carga", "Contenedor", "Tipo contenedor",
  "Booking", "Armador", "Chofer", "Vehículo", "Precio", "Precio incluye IVA", "Precio neto", "Remito", "Facturas",
];

export function csvViajes(viajes: ViajeExport[], estados: Record<string, string> = {}): string {
  const filas: Celda[][] = viajes.map((v) => [
    fechaCsv(v.fecha),
    estados[v.estado] ?? v.estado,
    v.cliente,
    v.cuitCliente ?? "",
    v.origen,
    v.destino,
    v.tipoCarga,
    v.contenedorNum ?? "",
    v.tipoContenedor ?? "",
    v.booking ?? "",
    v.armador ?? "",
    v.chofer ?? "",
    v.vehiculo ?? "",
    v.precio ?? "",
    v.precio == null ? "" : v.precioConIva ? "Sí" : "No",
    v.precio == null ? "" : r2(v.precioConIva ? v.precio / 1.21 : v.precio),
    v.nroRemito ?? "",
    v.facturas.join(" / "),
  ]);
  return armarCsv(ENCABEZADO_VIAJES, filas);
}

/** Nombre de archivo seguro para Content-Disposition (solo [a-z0-9-_.]). */
export function nombreArchivo(base: string): string {
  return base.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "reporte";
}

// ── Plata: período (Hoy / Semana / Mes / Mes anterior / Año) y export ───────

export type PeriodoPlata = "hoy" | "semana" | "mes" | "mes-anterior" | "anio";

export const PERIODOS_PLATA: { id: PeriodoPlata; label: string }[] = [
  { id: "hoy", label: "Hoy" },
  { id: "semana", label: "Semana" },
  { id: "mes", label: "Mes" },
  { id: "mes-anterior", label: "Mes anterior" },
  { id: "anio", label: "Año" },
];

/** ?periodo= válido → período; cualquier otra cosa → "mes" (el default). */
export function parsePeriodo(v: unknown): PeriodoPlata {
  return PERIODOS_PLATA.some((p) => p.id === v) ? (v as PeriodoPlata) : "mes";
}

/**
 * Rango [gte, lt) del período en días calendario de hora argentina (UTC-3), para fechas guardadas como día 00:00 UTC.
 * Semana = de lunes a domingo de la semana actual. Año = año calendario actual.
 */
export function rangoPeriodo(p: PeriodoPlata, ahora = new Date()): { gte: Date; lt: Date } {
  const ar = new Date(ahora.getTime() - 3 * 3600_000);
  const y = ar.getUTCFullYear();
  const m = ar.getUTCMonth();
  const d = ar.getUTCDate();
  if (p === "hoy") return { gte: new Date(Date.UTC(y, m, d)), lt: new Date(Date.UTC(y, m, d + 1)) };
  if (p === "semana") {
    const lunes = d - ((ar.getUTCDay() + 6) % 7);
    return { gte: new Date(Date.UTC(y, m, lunes)), lt: new Date(Date.UTC(y, m, lunes + 7)) };
  }
  if (p === "anio") return { gte: new Date(Date.UTC(y, 0, 1)), lt: new Date(Date.UTC(y + 1, 0, 1)) };
  const mes = mesActual(ahora);
  return rangoMes(p === "mes-anterior" ? mesAnterior(mes) : mes);
}

/** "hoy", "semana del 30/11", "diciembre 2026", "2026". */
export function nombrePeriodo(p: PeriodoPlata, ahora = new Date()): string {
  const r = rangoPeriodo(p, ahora);
  if (p === "hoy") return `hoy ${fechaCsv(r.gte).slice(0, 5)}`;
  if (p === "semana") return `semana del ${fechaCsv(r.gte).slice(0, 5)}`;
  if (p === "anio") return String(r.gte.getUTCFullYear());
  return nombreMes({ y: r.gte.getUTCFullYear(), m: r.gte.getUTCMonth() + 1, clave: "" });
}

export type MovimientoPlata = {
  fecha: Date;
  concepto: "Factura" | "Nota de crédito" | "Cobro" | "Gasto";
  comprobante: string;
  detalle: string;
  /** Con signo: facturas y cobros suman, notas de crédito y gastos restan. */
  importe: number;
};

export const ENCABEZADO_PLATA = ["Fecha", "Concepto", "Comprobante / tipo", "Detalle", "Importe"];

/** CSV de Plata: movimientos del período (por fecha) y al final los totales de las tarjetas. */
export function csvPlata(
  movimientos: MovimientoPlata[],
  totales: { facturado: number; cobrado: number; porCobrar: number; gastos: number; margen: number }
): string {
  const filas: Celda[][] = [...movimientos]
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime())
    .map((x) => [fechaCsv(x.fecha), x.concepto, x.comprobante, x.detalle, x.importe]);
  filas.push(
    [],
    ["", "TOTAL", "", "Facturado (con IVA)", totales.facturado],
    ["", "TOTAL", "", "Cobrado", totales.cobrado],
    ["", "TOTAL", "", "Gastos", totales.gastos],
    ["", "TOTAL", "", "Margen (facturado neto − egresos)", totales.margen],
    ["", "HOY", "", "Por cobrar (saldo de clientes)", totales.porCobrar]
  );
  return armarCsv(ENCABEZADO_PLATA, filas);
}
