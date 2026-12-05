// Planilla de seguros (vehículos + choferes): cálculo puro, sin base. Lo usan lib/seguros.ts (servidor),
// la página /admin/flota/seguros, la descarga de la planilla y scripts/test-seguros.mts.
// No recalcula vencimientos: el estado de cada póliza/cuota sale de `estadoSeguro` (lib/documento-vehiculo)
// y el de ART/AP de `estadoVencimiento` (lib/vencimientos); acá solo se traduce a un semáforo común.

import type { EstadoSeguro } from "./documento-vehiculo";
import { estadoVencimiento, fechaCorta, textoDias } from "./vencimientos";
import { numeroAR } from "./comprobantes-arca";

/**
 * Importe de un pago de seguro tal como lo escribe el usuario: "1.500,50", "1500.50", "1.500", 1500.5.
 * null si vino vacío, "invalido" si no se entiende o está fuera de rango.
 */
export function montoSeguro(v: unknown): number | null | "invalido" {
  if (v == null || (typeof v === "string" && !v.trim())) return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? numeroAR(v) : null;
  if (n == null || !Number.isFinite(n) || n < 0 || n > 1e10) return "invalido";
  return Math.round(n * 100) / 100;
}

/** Semáforo de la planilla. "por_vencer" = vence en 30 días o menos (cupones: los días de aviso de cuotas). */
export type EstadoPlanilla = "al_dia" | "por_vencer" | "vencido" | "sin_datos";

export const ESTADO_PLANILLA_LABEL: Record<EstadoPlanilla, string> = {
  al_dia: "Al día",
  por_vencer: "Vence pronto",
  vencido: "Vencido",
  sin_datos: "Sin datos",
};

export const ESTADO_PLANILLA_COLOR: Record<EstadoPlanilla, string> = {
  al_dia: "bg-green-100 text-green-800",
  por_vencer: "bg-yellow-100 text-yellow-800",
  vencido: "bg-red-100 text-red-700",
  sin_datos: "bg-gray-100 text-gray-600",
};

const GRAVEDAD: Record<EstadoPlanilla, number> = { vencido: 0, por_vencer: 1, sin_datos: 2, al_dia: 3 };

/** El peor de varios estados (vencido > vence pronto > sin datos > al día). */
export function peorEstado(...estados: EstadoPlanilla[]): EstadoPlanilla {
  return estados.reduce((a, b) => (GRAVEDAD[b] < GRAVEDAD[a] ? b : a), "al_dia" as EstadoPlanilla);
}

// ── Vehículos ────────────────────────────────────────────────────────────────

export type FilaVehiculo = {
  id: string;
  patente: string;
  tipo: string;
  marcaModelo: string;
  anio: number | null;
  compania: string | null;
  poliza: string | null;
  vigenciaDesde: string | null; // ISO
  vigenciaHasta: string | null; // ISO
  /** Primera cuota sin pagar (vencida o próxima). */
  proxCuota: { vence: string; monto: number | null; dias: number } | null;
  ultimoPago: { fecha: string; monto: number | null } | null;
  estado: EstadoPlanilla;
  detalle: string;
};

export type PolizaInfo = { numero: string | null; desde: Date | string | null } | null;

const DIA = 86_400_000;
const diaUTC = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** Traduce el estado del seguro de un vehículo (estadoSeguro) a un renglón de la planilla. */
export function filaVehiculo(
  v: { id: string; patente: string; tipo: string; marca: string; modelo: string; anio: number | null; ciaSeguro: string | null },
  s: EstadoSeguro,
  poliza: PolizaInfo,
  ahora: Date = new Date()
): FilaVehiculo {
  const hoy = diaUTC(ahora);
  const impaga = s.cuotas.find((c) => !c.pagada);
  const proxCuota = impaga
    ? { vence: impaga.vence, monto: impaga.monto, dias: Math.round((diaUTC(new Date(impaga.vence)) - hoy) / DIA) }
    : null;
  const ult = s.pagos[0] ?? null; // estadoSeguro los devuelve del más nuevo al más viejo
  const pol = s.vence ? estadoVencimiento(s.vence, "seguro_vehiculo", ahora) : null;

  let estado: EstadoPlanilla;
  let detalle: string;
  if (pol?.estado === "vencido") {
    estado = "vencido";
    detalle = `Póliza vencida el ${fechaCorta(s.vence)}`;
  } else if (s.pago === "impago") {
    estado = "vencido";
    detalle = `${s.impagas} cuota${s.impagas > 1 ? "s" : ""} vencida${s.impagas > 1 ? "s" : ""} sin pago (desde ${fechaCorta(impaga?.vence)})`;
  } else if (!s.vence) {
    estado = "sin_datos";
    detalle = "Falta cargar la póliza";
  } else if (pol?.estado === "por_vencer") {
    estado = "por_vencer";
    detalle = `Póliza ${textoDias(pol.dias)} (${fechaCorta(s.vence)})`;
  } else if (s.pago === "por_vencer" && s.proximo) {
    estado = "por_vencer";
    detalle = `Cuota ${textoDias(s.proximo.dias)} (${fechaCorta(s.proximo.vence)})`;
  } else if (s.pago === "sin_cupones") {
    estado = "sin_datos";
    detalle = "Póliza vigente; faltan los cupones de las cuotas";
  } else {
    estado = "al_dia";
    detalle = s.proximo ? `Próxima cuota ${fechaCorta(s.proximo.vence)}` : "Cuotas cargadas pagas";
  }

  return {
    id: v.id,
    patente: v.patente,
    tipo: v.tipo,
    marcaModelo: `${v.marca} ${v.modelo}`.trim(),
    anio: v.anio,
    compania: s.compania ?? v.ciaSeguro,
    poliza: poliza?.numero ?? null,
    vigenciaDesde: poliza?.desde ? new Date(poliza.desde).toISOString() : null,
    vigenciaHasta: s.vence,
    proxCuota,
    ultimoPago: ult ? { fecha: ult.fecha, monto: ult.monto } : null,
    estado,
    detalle,
  };
}

// ── Choferes: ART y Accidentes Personales ────────────────────────────────────

export type Cobertura = {
  estado: EstadoPlanilla;
  vence: string | null; // ISO
  dias: number | null;
  compania: string | null;
  numero: string | null;
  documentoId: string | null;
};

export type DocCobertura = {
  id: string;
  vencimiento: Date | string | null;
  emisor?: string | null;
  numero?: string | null;
};

/**
 * Cobertura de una persona con los documentos que la cubren (propios o nóminas que la nombran):
 * manda el de vencimiento más lejano. Sin documento → sin datos.
 */
export function cobertura(docs: DocCobertura[], tipo: "art" | "seguro_ap", ahora: Date = new Date()): Cobertura {
  const d = [...docs].sort(
    (a, b) => (b.vencimiento ? new Date(b.vencimiento).getTime() : 0) - (a.vencimiento ? new Date(a.vencimiento).getTime() : 0)
  )[0];
  if (!d) return { estado: "sin_datos", vence: null, dias: null, compania: null, numero: null, documentoId: null };
  const e = estadoVencimiento(d.vencimiento, tipo, ahora);
  const estado: EstadoPlanilla =
    e.estado === "vencido" ? "vencido" : e.estado === "por_vencer" ? "por_vencer" : e.estado === "vigente" ? "al_dia" : "sin_datos";
  return {
    estado,
    vence: d.vencimiento ? new Date(d.vencimiento).toISOString() : null,
    dias: e.dias,
    compania: d.emisor ?? null,
    numero: d.numero ?? null,
    documentoId: d.id,
  };
}

/** AP vigente = cubre hoy (al día o vence pronto). */
export const apVigente = (c: Cobertura) => c.estado === "al_dia" || c.estado === "por_vencer";

/**
 * ¿Es chofer? La categoría es texto libre: cuenta como chofer si maneja un vehículo asignado, si su
 * categoría lo dice, o si no tiene categoría (en Oro Blanco casi todo el personal maneja).
 */
export function esChofer(e: { categoria: string | null; vehiculoId: string | null; acopladoId: string | null }): boolean {
  if (e.vehiculoId || e.acopladoId) return true;
  const c = (e.categoria ?? "").trim();
  return !c || /chofer|conductor|camion|transport/i.test(c.normalize("NFD").replace(/[̀-ͯ]/g, ""));
}

export type FilaChofer = {
  id: string;
  nombre: string;
  cuit: string | null;
  art: Cobertura;
  ap: Cobertura;
  estado: EstadoPlanilla;
};

// ── Resumen ──────────────────────────────────────────────────────────────────

export type ResumenSeguros = { vencidos: number; porVencer: number; sinDatos: number; choferesSinAP: number };

/** Contadores para la home: vehículos por estado y choferes sin AP vigente. */
export function contarResumen(vehiculos: Pick<FilaVehiculo, "estado">[], choferes: Pick<FilaChofer, "ap">[]): ResumenSeguros {
  return {
    vencidos: vehiculos.filter((v) => v.estado === "vencido").length,
    porVencer: vehiculos.filter((v) => v.estado === "por_vencer").length,
    sinDatos: vehiculos.filter((v) => v.estado === "sin_datos").length,
    choferesSinAP: choferes.filter((c) => !apVigente(c.ap)).length,
  };
}

/** Ordena por gravedad (vencido primero) y después por patente / nombre. */
export function ordenarPorEstado<T extends { estado: EstadoPlanilla }>(filas: T[], clave: (t: T) => string): T[] {
  return [...filas].sort((a, b) => GRAVEDAD[a.estado] - GRAVEDAD[b.estado] || clave(a).localeCompare(clave(b), "es"));
}

// ── Planilla (CSV para Excel) y resumen para WhatsApp ───────────────────────

const pesos = (n: number | null | undefined) => (n != null ? `$ ${n.toLocaleString("es-AR", { maximumFractionDigits: 2 })}` : "");
/** Número para Excel en es-AR: sin separador de miles, coma decimal. */
const numeroCSV = (n: number | null | undefined) => (n != null ? String(Math.round(n * 100) / 100).replace(".", ",") : "");
/** DD/MM/AAAA con ceros (fecha guardada a medianoche UTC). */
const fechaCSV = (iso: string | Date | null | undefined) => {
  if (!iso) return "";
  const f = new Date(iso);
  if (isNaN(f.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(f.getUTCDate())}/${p(f.getUTCMonth() + 1)}/${f.getUTCFullYear()}`;
};

function celda(v: string | number | null | undefined): string {
  const s = v == null ? "" : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const linea = (cols: (string | number | null | undefined)[]) => cols.map(celda).join(";");

/**
 * Planilla en CSV separado por ";" (Excel en español lo abre en columnas) con BOM para los acentos.
 * Dos bloques: vehículos y choferes.
 */
export function planillaCSV(vehiculos: FilaVehiculo[], choferes: FilaChofer[], ahora: Date = new Date()): string {
  const out: string[] = [];
  out.push(linea([`Oro Blanco — Seguros de la flota al ${fechaCSV(ahora)}`]));
  out.push("");
  out.push(
    linea([
      "Patente", "Tipo", "Marca y modelo", "Año", "Compañía", "Nº póliza", "Vigencia desde", "Vigencia hasta",
      "Próx. vto. cuota", "Importe próx. cuota", "Último pago", "Importe último pago", "Estado", "Detalle",
    ])
  );
  for (const v of vehiculos) {
    out.push(
      linea([
        v.patente, v.tipo, v.marcaModelo, v.anio, v.compania, v.poliza, fechaCSV(v.vigenciaDesde), fechaCSV(v.vigenciaHasta),
        fechaCSV(v.proxCuota?.vence), numeroCSV(v.proxCuota?.monto), fechaCSV(v.ultimoPago?.fecha), numeroCSV(v.ultimoPago?.monto),
        ESTADO_PLANILLA_LABEL[v.estado], v.detalle,
      ])
    );
  }
  out.push("");
  out.push(linea(["Choferes"]));
  out.push(
    linea(["Chofer", "CUIL", "ART hasta", "Estado ART", "AP compañía", "AP nº póliza", "AP hasta", "Estado AP"])
  );
  for (const c of choferes) {
    out.push(
      linea([
        c.nombre, c.cuit, fechaCSV(c.art.vence), ESTADO_PLANILLA_LABEL[c.art.estado],
        c.ap.compania, c.ap.numero, fechaCSV(c.ap.vence), apVigente(c.ap) ? ESTADO_PLANILLA_LABEL[c.ap.estado] : c.ap.estado === "vencido" ? "Vencido" : "Sin AP",
      ])
    );
  }
  return "﻿" + out.join("\r\n") + "\r\n";
}

/** Texto corto para pegar en WhatsApp: lo vencido, lo que vence pronto y los choferes sin AP. */
export function textoResumen(vehiculos: FilaVehiculo[], choferes: FilaChofer[], ahora: Date = new Date()): string {
  const r = contarResumen(vehiculos, choferes);
  const renglon = (v: FilaVehiculo) => {
    const monto = v.proxCuota?.monto != null && v.estado !== "sin_datos" ? ` · ${pesos(v.proxCuota.monto)}` : "";
    return `• ${v.patente} (${v.tipo}${v.compania ? `, ${v.compania}` : ""}): ${v.detalle}${monto}`;
  };
  const partes: string[] = [`*Seguros Oro Blanco — ${fechaCorta(ahora)}*`];
  const venc = vehiculos.filter((v) => v.estado === "vencido");
  const pronto = vehiculos.filter((v) => v.estado === "por_vencer");
  if (venc.length) partes.push("", `*Vencido (${venc.length})*`, ...venc.map(renglon));
  if (pronto.length) partes.push("", `*Vence pronto (${pronto.length})*`, ...pronto.map(renglon));
  const sinAP = choferes.filter((c) => !apVigente(c.ap));
  if (sinAP.length) {
    partes.push(
      "",
      `*Choferes sin seguro AP vigente (${sinAP.length})*`,
      ...sinAP.map((c) => `• ${c.nombre}${c.ap.vence ? ` (venció ${fechaCorta(c.ap.vence)})` : ""}`)
    );
  }
  const artMal = choferes.filter((c) => c.art.estado === "vencido" || c.art.estado === "sin_datos");
  if (artMal.length) partes.push("", `*Choferes sin ART vigente (${artMal.length})*`, ...artMal.map((c) => `• ${c.nombre}`));
  if (!venc.length && !pronto.length && !sinAP.length && !artMal.length) partes.push("", "Todo al día.");
  if (r.sinDatos) partes.push("", `(${r.sinDatos} vehículo${r.sinDatos > 1 ? "s" : ""} sin datos completos de seguro)`);
  return partes.join("\n");
}
