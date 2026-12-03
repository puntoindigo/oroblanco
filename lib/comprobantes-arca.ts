// Parser puro (sin Prisma ni red) del CSV/ZIP "Mis Comprobantes" de ARCA y reglas de conciliación con gastos.
// Se testea con: npx tsx scripts/test-comprobantes.mts
import { inflateRawSync } from "zlib";

export const MAX_ARCHIVO_BYTES = 2 * 1024 * 1024; // límite del upload
export const MAX_DESCOMPRIMIDO_BYTES = 10 * 1024 * 1024; // límite del CSV dentro del ZIP
export const MAX_FILAS = 5000;

/** Código de comprobante ARCA → etiqueta usada en Factura.tipo. */
export const TIPO_COMPROBANTE: Record<number, string> = {
  1: "FAC A", 2: "NDB A", 3: "NDC A", 4: "REC A",
  6: "FAC B", 7: "NDB B", 8: "NDC B", 9: "REC B",
  11: "FAC C", 12: "NDB C", 13: "NDC C", 15: "REC C",
  51: "FAC M", 52: "NDB M", 53: "NDC M",
  63: "LIQ A", 64: "LIQ B", 81: "TKT",
  201: "FCE A", 202: "NDB FCE A", 203: "NDC FCE A",
  206: "FCE B", 207: "NDB FCE B", 208: "NDC FCE B",
  211: "FCE C", 212: "NDB FCE C", 213: "NDC FCE C",
};

/** true si el tipo resta (nota de crédito). */
export function esNotaCredito(tipo: string): boolean {
  return /^NDC\b/.test(tipo);
}

export function soloDigitosCuit(s: string | null | undefined): string {
  return (s ?? "").replace(/\D/g, "");
}

// ───────────────────────── Texto / CSV ─────────────────────────

/** Decodifica el CSV: UTF-8 (con o sin BOM); si no es UTF-8 válido, Windows-1252. */
export function decodificarTexto(buf: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

/** Parte un CSV con separador `;` respetando comillas dobles (y "" como comilla escapada). */
export function parsearCsv(texto: string, sep = ";"): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = "";
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else comillas = false;
      } else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) {
      fila.push(campo);
      campo = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && texto[i + 1] === "\n") i++;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else campo += ch;
  }
  if (campo || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas.filter((f) => f.some((c) => c.trim() !== ""));
}

/** Normaliza un encabezado: minúsculas, sin acentos ni puntuación. "Imp. Neto Gravado" → "imp neto gravado". */
export function normalizarEncabezado(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, " ")
    .trim();
}

/** Número con formato AR ("1.234,56", "1234,56") o con punto decimal ("1234.56"). */
export function numeroAR(v: string | undefined): number | null {
  const s = (v ?? "").trim().replace(/\s|\$/g, "");
  if (!s) return 0;
  let normal: string;
  if (s.includes(",")) normal = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) normal = s.replace(/\./g, "");
  else normal = s;
  if (!/^-?\d+(\.\d+)?$/.test(normal)) return null;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

/** "dd/mm/aaaa" o "aaaa-mm-dd" → Date (UTC 00:00). */
export function fechaComprobante(v: string | undefined): Date | null {
  const s = (v ?? "").trim();
  let y: number, m: number, d: number;
  let r = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (r) [y, m, d] = [+r[1], +r[2], +r[3]];
  else {
    r = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!r) return null;
    [d, m, y] = [+r[1], +r[2], +r[3]];
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const f = new Date(Date.UTC(y, m - 1, d));
  return f.getUTCDate() === d ? f : null;
}

/** "1", "001", "1 - Factura A", "Factura A", "Nota de Crédito B" → etiqueta. */
export function tipoDesdeTexto(v: string | undefined): { cod: number | null; label: string } | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  const num = s.match(/^(\d{1,3})\b/);
  if (num) {
    const cod = Number(num[1]);
    return { cod, label: TIPO_COMPROBANTE[cod] ?? `Tipo ${cod}` };
  }
  const n = normalizarEncabezado(s);
  const letra = n.match(/\b([abcm])$/)?.[1]?.toUpperCase();
  if (!letra) return null;
  if (n.startsWith("factura")) return { cod: null, label: `FAC ${letra}` };
  if (n.includes("nota de credito")) return { cod: null, label: `NDC ${letra}` };
  if (n.includes("nota de debito")) return { cod: null, label: `NDB ${letra}` };
  if (n.startsWith("recibo")) return { cod: null, label: `REC ${letra}` };
  return null;
}

type Col =
  | "fecha" | "tipo" | "pv" | "numero" | "cae" | "doc" | "denominacion"
  | "neto" | "noGravado" | "exento" | "otros" | "iva" | "total" | "moneda" | "cambio";

/** Alias aceptados por columna (encabezados ya normalizados). El primero que aparezca gana. */
const ALIAS: Record<Col, string[]> = {
  fecha: ["fecha de emision", "fecha"],
  tipo: ["tipo de comprobante", "tipo"],
  pv: ["punto de venta"],
  numero: ["numero desde", "numero"],
  cae: ["cod autorizacion", "codigo de autorizacion", "cae"],
  doc: ["nro doc emisor", "cuit emisor", "cuit nro doc emisor", "nro doc receptor", "cuit receptor"],
  denominacion: ["denominacion emisor", "denominacion receptor"],
  neto: ["imp neto gravado total", "imp neto gravado", "total neto gravado", "neto gravado"],
  noGravado: ["imp neto no gravado", "neto no gravado"],
  exento: ["imp op exentas", "op exentas"],
  otros: ["otros tributos", "imp otros tributos"],
  iva: ["total iva", "iva", "imp iva"],
  total: ["imp total", "importe total", "total"],
  moneda: ["moneda"],
  cambio: ["tipo cambio", "tipo de cambio"],
};

export type FilaComprobante = {
  linea: number;
  fecha: Date;
  tipo: string;
  tipoCod: number | null;
  puntoVenta: string; // 4+ dígitos con ceros
  numero: string; // 8 dígitos con ceros
  cuit: string;
  razonSocial: string;
  cae: string | null;
  montoNeto: number;
  iva: number;
  otrosTributos: number;
  total: number;
};

export type ResultadoParseo = {
  movimiento: "recibida" | "emitida";
  filas: FilaComprobante[];
  errores: string[];
};

/** Parsea "Mis Comprobantes" (Recibidos o Emitidos), con o sin fila de título arriba del encabezado. */
export function parsearMisComprobantes(texto: string): ResultadoParseo {
  const tabla = parsearCsv(texto);
  if (!tabla.length) throw new Error("El archivo está vacío.");
  if (tabla.length > MAX_FILAS + 5) throw new Error(`El archivo tiene más de ${MAX_FILAS} filas: partilo por período.`);

  // Encabezado: la primera de las primeras 5 filas que tenga fecha, tipo, punto de venta y total.
  let iHead = -1;
  let idx: Partial<Record<Col, number>> = {};
  for (let i = 0; i < Math.min(5, tabla.length); i++) {
    const heads = tabla[i].map(normalizarEncabezado);
    const encontrado: Partial<Record<Col, number>> = {};
    for (const col of Object.keys(ALIAS) as Col[]) {
      for (const a of ALIAS[col]) {
        const j = heads.indexOf(a);
        if (j !== -1) {
          encontrado[col] = j;
          break;
        }
      }
    }
    if (encontrado.fecha !== undefined && encontrado.tipo !== undefined && encontrado.pv !== undefined && encontrado.total !== undefined) {
      iHead = i;
      idx = encontrado;
      break;
    }
  }
  if (iHead === -1) {
    throw new Error(
      "Formato no reconocido: no se encontró el encabezado de 'Mis Comprobantes' (Fecha; Tipo; Punto de Venta; … Imp. Total)."
    );
  }
  if (idx.numero === undefined) throw new Error("Falta la columna 'Número Desde'.");
  if (idx.doc === undefined) throw new Error("Falta la columna del CUIT / Nro. Doc. del emisor.");

  const headsNorm = tabla[iHead].map(normalizarEncabezado);
  const movimiento: ResultadoParseo["movimiento"] =
    headsNorm[idx.doc]?.includes("receptor") ? "emitida" : "recibida";

  const filas: FilaComprobante[] = [];
  const errores: string[] = [];
  const cel = (f: string[], c: Col) => (idx[c] === undefined ? "" : (f[idx[c]!] ?? "").trim());

  for (let i = iHead + 1; i < tabla.length; i++) {
    const f = tabla[i];
    const linea = i + 1;
    const fechaTxt = cel(f, "fecha");
    // Filas de totales o notas al pie: sin fecha y sin número.
    if (!fechaTxt && !cel(f, "numero")) continue;
    const fecha = fechaComprobante(fechaTxt);
    if (!fecha) {
      errores.push(`Línea ${linea}: fecha inválida`);
      continue;
    }
    const tipo = tipoDesdeTexto(cel(f, "tipo"));
    if (!tipo) {
      errores.push(`Línea ${linea}: tipo de comprobante no reconocido`);
      continue;
    }
    const pv = Number(cel(f, "pv").replace(/\D/g, "") || NaN);
    const nro = Number(cel(f, "numero").replace(/\D/g, "") || NaN);
    if (!Number.isInteger(pv) || pv < 0 || pv > 99999 || !Number.isInteger(nro) || nro < 1 || nro > 99999999) {
      errores.push(`Línea ${linea}: punto de venta o número inválido`);
      continue;
    }
    const cuit = soloDigitosCuit(cel(f, "doc")).slice(0, 11);
    if (movimiento === "recibida" && cuit.length !== 11) {
      errores.push(`Línea ${linea}: CUIT del emisor inválido`);
      continue;
    }
    const nums = {
      neto: numeroAR(cel(f, "neto")),
      noGravado: numeroAR(cel(f, "noGravado")),
      exento: numeroAR(cel(f, "exento")),
      otros: numeroAR(cel(f, "otros")),
      iva: numeroAR(cel(f, "iva")),
      total: numeroAR(cel(f, "total")),
    };
    if (Object.values(nums).some((n) => n === null)) {
      errores.push(`Línea ${linea}: importe con formato inválido`);
      continue;
    }
    let k = 1;
    const moneda = normalizarEncabezado(cel(f, "moneda"));
    if (moneda && !["$", "pes", "ars", "pesos", ""].includes(moneda)) {
      const tc = numeroAR(cel(f, "cambio"));
      if (!tc || tc <= 0) {
        errores.push(`Línea ${linea}: comprobante en moneda extranjera sin tipo de cambio`);
        continue;
      }
      k = tc;
    }
    const r2 = (n: number) => Math.round(n * k * 100) / 100;
    const total = r2(nums.total!);
    if (!Number.isFinite(total) || total === 0) {
      errores.push(`Línea ${linea}: total en cero`);
      continue;
    }
    const cae = cel(f, "cae").replace(/\D/g, "");
    filas.push({
      linea,
      fecha,
      tipo: tipo.label,
      tipoCod: tipo.cod,
      puntoVenta: String(pv).padStart(4, "0"),
      numero: String(nro).padStart(8, "0"),
      cuit,
      razonSocial: cel(f, "denominacion").replace(/\s+/g, " ").slice(0, 200) || (cuit ? `CUIT ${cuit}` : "Sin denominación"),
      cae: cae && cae.length <= 20 ? cae : null,
      montoNeto: r2(nums.neto! + nums.noGravado! + nums.exento!),
      iva: r2(nums.iva!),
      otrosTributos: r2(nums.otros!),
      total,
    });
  }
  return { movimiento, filas, errores };
}

// ───────────────────────── ZIP ─────────────────────────

/**
 * Extrae el primer .csv de un ZIP (store o deflate), sin dependencias.
 * Valida tamaños declarados y limita la descompresión (anti zip-bomb).
 */
export function extraerCsvDeZip(zip: Buffer, maxBytes = MAX_DESCOMPRIMIDO_BYTES): Buffer {
  const EOCD = 0x06054b50;
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i--) {
    if (zip.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error("ZIP inválido.");
  const total = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  if (total > 100) throw new Error("El ZIP tiene demasiados archivos.");
  for (let k = 0; k < total; k++) {
    if (p + 46 > zip.length || zip.readUInt32LE(p) !== 0x02014b50) throw new Error("ZIP inválido (directorio).");
    const flags = zip.readUInt16LE(p + 8);
    const metodo = zip.readUInt16LE(p + 10);
    const comp = zip.readUInt32LE(p + 20);
    const desc = zip.readUInt32LE(p + 24);
    const nLen = zip.readUInt16LE(p + 28);
    const xLen = zip.readUInt16LE(p + 30);
    const cLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const nombre = zip.subarray(p + 46, p + 46 + nLen).toString("utf8");
    p += 46 + nLen + xLen + cLen;
    if (!/\.csv$/i.test(nombre) || nombre.startsWith("__MACOSX/")) continue;
    if (flags & 1) throw new Error("El ZIP está encriptado.");
    if (desc > maxBytes) throw new Error("El CSV dentro del ZIP es demasiado grande.");
    if (local + 30 > zip.length || zip.readUInt32LE(local) !== 0x04034b50) throw new Error("ZIP inválido (cabecera).");
    const ini = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    if (ini + comp > zip.length) throw new Error("ZIP truncado.");
    const datos = zip.subarray(ini, ini + comp);
    if (metodo === 0) return Buffer.from(datos);
    if (metodo === 8) {
      try {
        return inflateRawSync(datos, { maxOutputLength: maxBytes });
      } catch {
        throw new Error("No se pudo descomprimir el CSV (dañado o demasiado grande).");
      }
    }
    throw new Error("Compresión del ZIP no soportada.");
  }
  throw new Error("El ZIP no contiene ningún .csv.");
}

/** Lee el archivo subido (CSV o ZIP por magic bytes) y devuelve el texto del CSV. */
export function textoDesdeArchivo(buf: Buffer): string {
  const esZip = buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50;
  const csv = esZip ? extraerCsvDeZip(buf) : buf;
  // Un CSV no tiene bytes nulos: si los hay, es otro formato (xlsx, pdf…).
  if (csv.subarray(0, 4096).includes(0)) throw new Error("El archivo no es un CSV de texto.");
  return decodificarTexto(csv);
}

// ───────────────────────── Conciliación con gastos ─────────────────────────

export type GastoCandidato = {
  id: string;
  fecha: Date;
  monto: number;
  descripcion: string;
  proveedorCuit: string | null;
  nroComprobante: string | null;
};

export type Propuesta = { gastoId: string; puntaje: number; motivo: string };

const DIA_MS = 864e5;

/**
 * Propone gastos que podrían ser esta factura recibida: monto ±1% del total y fecha ±7 días.
 * Si el gasto ya tiene CUIT de proveedor, tiene que coincidir. Ordena por puntaje (mejor primero).
 */
export function proponerConciliacion(
  factura: { cuit: string; total: number; fecha: Date; puntoVenta: string; numero: string },
  gastos: GastoCandidato[]
): Propuesta[] {
  const total = Math.abs(factura.total);
  const nroCorto = String(Number(factura.numero));
  const out: Propuesta[] = [];
  for (const g of gastos) {
    const dMonto = Math.abs(Math.abs(g.monto) - total);
    if (dMonto > total * 0.01) continue;
    const dDias = Math.abs(g.fecha.getTime() - factura.fecha.getTime()) / DIA_MS;
    if (dDias > 7) continue;
    const gCuit = soloDigitosCuit(g.proveedorCuit);
    if (gCuit && gCuit !== factura.cuit) continue;
    const motivos: string[] = [];
    let puntaje = 1 - dMonto / (total * 0.01 || 1) * 0.5 - dDias / 14;
    if (gCuit) {
      puntaje += 2;
      motivos.push("mismo CUIT");
    }
    const nroG = (g.nroComprobante ?? "").replace(/\D/g, "");
    if (nroG && (nroG.endsWith(factura.numero) || nroG.replace(/^0+/, "").endsWith(nroCorto))) {
      puntaje += 2;
      motivos.push("mismo nº de comprobante");
    }
    motivos.push(dMonto < 0.01 ? "mismo monto" : "monto ±1%");
    motivos.push(dDias < 1 ? "misma fecha" : `${Math.round(dDias)} día(s) de diferencia`);
    out.push({ gastoId: g.id, puntaje: Math.round(puntaje * 1000) / 1000, motivo: motivos.join(" · ") });
  }
  return out.sort((a, b) => b.puntaje - a.puntaje);
}
