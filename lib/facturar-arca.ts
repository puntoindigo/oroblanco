// Factura emitida adjuntada a mano: lectura del nombre de archivo de ARCA y armado del borrador editable.
// Puro (sin Prisma ni red), solo servidor (comprobantes-arca usa zlib). Test: npx tsx scripts/test-facturar.mts
import { esNotaCredito, fechaComprobante, numeroAR, soloDigitosCuit, TIPO_COMPROBANTE, tipoDesdeTexto } from "./comprobantes-arca";

// ── Factura adjunta ─────────────────────────────────────────────────────────

/**
 * Tipos que se pueden cargar a mano en /admin/facturar: solo los que facturan viajes (facturas, FCE y notas
 * de débito). Las notas de crédito restan y no pasan viajes a Facturado: no se cargan desde acá.
 */
export const TIPOS_MANUALES = ["FAC A", "FAC B", "FAC C", "FAC M", "NDB A", "NDB B", "FCE A", "FCE B"];

export const ERROR_NOTA_CREDITO = "Las notas de crédito no se cargan acá: solo facturas y notas de débito.";

export type DatosArchivoArca = { cuitEmisor: string; tipoCod: number; tipo: string | null; puntoVenta: string; numero: string };

/**
 * Nombre del PDF que descarga ARCA: CUITEMISOR_TIPO_PV_NUMERO.pdf, p. ej. 30718188403_001_00001_00000169.pdf
 * → tipo 001 (FAC A), PV 0001, número 00000169. Tolera sufijos del navegador ("(1)", " copia").
 */
export function parsearNombreArchivoArca(nombre: string | null | undefined): DatosArchivoArca | null {
  const base = (nombre ?? "").split(/[\\/]/).pop() ?? "";
  const m = base.match(/^(\d{11})_(\d{1,3})_(\d{1,5})_(\d{1,8})(?:\D.*)?$/);
  if (!m) return null;
  const tipoCod = Number(m[2]);
  const pv = Number(m[3]);
  const nro = Number(m[4]);
  if (!tipoCod || !pv || !nro) return null;
  return {
    cuitEmisor: m[1],
    tipoCod,
    tipo: TIPO_COMPROBANTE[tipoCod] ?? null,
    puntoVenta: formatoPuntoVenta(pv),
    numero: formatoNumero(nro),
  };
}

/** Mismo formato que guarda la emisión por ARCA: PV 4 dígitos, número 8. */
export function formatoPuntoVenta(v: string | number): string {
  return String(v).replace(/\D/g, "").replace(/^0+(?=\d)/, "").padStart(4, "0");
}
export function formatoNumero(v: string | number): string {
  return String(v).replace(/\D/g, "").replace(/^0+(?=\d)/, "").padStart(8, "0");
}

/** Lo que se muestra (editable) en la confirmación antes de guardar. */
export type BorradorFactura = {
  tipo: string;
  puntoVenta: string;
  numero: string;
  fecha: string; // YYYY-MM-DD
  cuit: string;
  razonSocial: string;
  montoNeto: number;
  iva: number;
  total: number;
};

/** Lectura de la IA, ya validada (null en lo que no leyó). */
export type LecturaFactura = Partial<{ [K in keyof BorradorFactura]: BorradorFactura[K] | null }> & {
  cuitEmisor?: string | null;
  /** Descripción / concepto del ítem ("Flete a Córdoba"): de ahí sale el origen/destino sugerido. */
  descripcion?: string | null;
};

/**
 * Arma el borrador: parte de lo esperado por los viajes elegidos, encima lo que leyó la IA y, para
 * tipo/PV/número, manda el nombre del archivo de ARCA (es exacto).
 */
export function armarBorrador(esperado: BorradorFactura, lectura: LecturaFactura | null, archivo: DatosArchivoArca | null): BorradorFactura {
  const b: BorradorFactura = { ...esperado };
  if (lectura) {
    for (const k of Object.keys(b) as (keyof BorradorFactura)[]) {
      const v = lectura[k];
      if (v != null && v !== "") (b as Record<string, unknown>)[k] = v;
    }
  }
  if (archivo) {
    if (archivo.tipo) b.tipo = archivo.tipo;
    b.puntoVenta = archivo.puntoVenta;
    b.numero = archivo.numero;
  }
  b.puntoVenta = b.puntoVenta ? formatoPuntoVenta(b.puntoVenta) : "";
  b.numero = b.numero ? formatoNumero(b.numero) : "";
  return b;
}

/** Diferencia relevante entre lo leído y lo esperado (para avisar antes de guardar). */
export function difiereTotal(a: number, b: number): boolean {
  return Math.abs(a - b) > 1;
}

// ── Lectura con IA ──────────────────────────────────────────────────────────

export const PROMPT_FACTURA = `Es una factura (o nota de crédito/débito) electrónica argentina emitida por ARCA/AFIP.
Devolvé SOLO un objeto JSON (sin texto alrededor), con null en lo que no figure:
{
  "codigoTipo": código numérico del comprobante (1 = Factura A, 6 = Factura B, 11 = Factura C, 3 = Nota de Crédito A, 8 = Nota de Crédito B…),
  "letra": "A" | "B" | "C" | "M",
  "puntoVenta": número de punto de venta (solo dígitos),
  "numero": número de comprobante (solo dígitos),
  "fecha": fecha de emisión "YYYY-MM-DD",
  "cuitEmisor": CUIT de quien emite (solo dígitos),
  "cuitReceptor": CUIT del cliente / receptor (solo dígitos),
  "razonSocialReceptor": razón social o nombre del cliente,
  "neto": importe neto gravado (número),
  "iva": total de IVA (número),
  "total": importe total (número),
  "cae": número de CAE,
  "descripcion": descripción o concepto del ítem facturado, tal cual figura (p. ej. "Flete a Córdoba")
}`;

function texto(v: unknown, max = 200): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

function importe(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? numeroAR(v) : null;
  return n != null && Number.isFinite(n) && n >= 0 && n < 1e11 ? Math.round(n * 100) / 100 : null;
}

/** Primer objeto JSON de la respuesta del modelo (tolera ```json y texto alrededor). */
function objetoJSON(raw: string): Record<string, unknown> | null {
  const limpio = raw.replace(/```(?:json)?\s*/g, "").trim();
  const ini = limpio.indexOf("{");
  const fin = limpio.lastIndexOf("}");
  if (ini === -1 || fin <= ini) return null;
  try {
    const j = JSON.parse(limpio.slice(ini, fin + 1));
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Valida la respuesta de la IA: lo dudoso queda en null (se completa con lo esperado o a mano). */
export function parsearLecturaFactura(raw: string): LecturaFactura | null {
  const j = objetoJSON(raw);
  if (!j) return null;
  const cod = Number(texto(j.codigoTipo)?.replace(/\D/g, ""));
  let tipo: string | null = cod && TIPO_COMPROBANTE[cod] ? TIPO_COMPROBANTE[cod] : null;
  if (!tipo) {
    const letra = texto(j.letra, 1)?.toUpperCase();
    tipo = letra && /^[ABCM]$/.test(letra) ? (tipoDesdeTexto(`Factura ${letra}`)?.label ?? null) : null;
  }
  const pv = texto(j.puntoVenta, 10)?.replace(/\D/g, "") ?? "";
  const nro = texto(j.numero, 12)?.replace(/\D/g, "") ?? "";
  const fecha = fechaComprobante(texto(j.fecha, 10) ?? undefined);
  const cuit = soloDigitosCuit(texto(j.cuitReceptor, 20));
  const cuitEmisor = soloDigitosCuit(texto(j.cuitEmisor, 20));
  return {
    tipo,
    puntoVenta: pv && pv.length <= 5 && Number(pv) > 0 ? formatoPuntoVenta(pv) : null,
    numero: nro && nro.length <= 8 && Number(nro) > 0 ? formatoNumero(nro) : null,
    fecha: fecha ? fecha.toISOString().slice(0, 10) : null,
    cuit: cuit.length === 11 ? cuit : null,
    cuitEmisor: cuitEmisor.length === 11 ? cuitEmisor : null,
    razonSocial: texto(j.razonSocialReceptor, 200),
    montoNeto: importe(j.neto),
    iva: importe(j.iva),
    total: importe(j.total),
    descripcion: texto(j.descripcion, 300),
  };
}

// ── Validación de lo confirmado ─────────────────────────────────────────────

/** Valida el borrador que confirma el usuario. Devuelve el error a mostrar o los datos normalizados. */
export function validarBorrador(b: unknown): { error: string } | { datos: BorradorFactura } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const tipo = typeof o.tipo === "string" ? o.tipo.trim().toUpperCase() : "";
  if (esNotaCredito(tipo)) return { error: ERROR_NOTA_CREDITO };
  if (!TIPOS_MANUALES.includes(tipo)) return { error: "Elegí el tipo de comprobante" };
  const pv = String(o.puntoVenta ?? "").replace(/\D/g, "");
  if (!pv || pv.length > 5 || Number(pv) < 1) return { error: "Punto de venta inválido" };
  const nro = String(o.numero ?? "").replace(/\D/g, "");
  if (!nro || nro.length > 8 || Number(nro) < 1) return { error: "Número de comprobante inválido" };
  const fecha = fechaComprobante(typeof o.fecha === "string" ? o.fecha : undefined);
  if (!fecha) return { error: "Fecha inválida" };
  const cuit = soloDigitosCuit(typeof o.cuit === "string" ? o.cuit : String(o.cuit ?? ""));
  if (cuit && cuit.length !== 11) return { error: "El CUIT debe tener 11 dígitos" };
  if (tipo.endsWith(" A") && !cuit) return { error: "Una factura A necesita el CUIT del cliente" };
  const razonSocial = typeof o.razonSocial === "string" ? o.razonSocial.trim().slice(0, 200) : "";
  if (!razonSocial) return { error: "Falta la razón social" };
  const montos = (["montoNeto", "iva", "total"] as const).map((k) => {
    const v = o[k];
    // Vacío no es cero (numeroAR("") da 0): el importe tiene que estar escrito.
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? numeroAR(v) : null;
    return n != null && Number.isFinite(n) && n >= 0 && n < 1e11 ? Math.round(n * 100) / 100 : null;
  });
  if (montos.some((n) => n == null)) return { error: "Revisá los importes" };
  const [montoNeto, iva, total] = montos as number[];
  if (total <= 0) return { error: "El total tiene que ser mayor a cero" };
  return {
    datos: {
      tipo,
      puntoVenta: formatoPuntoVenta(pv),
      numero: formatoNumero(nro),
      fecha: fecha.toISOString().slice(0, 10),
      cuit,
      razonSocial,
      montoNeto,
      iva,
      total,
    },
  };
}
