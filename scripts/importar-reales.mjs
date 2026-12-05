#!/usr/bin/env node
// Carga de datos reales de Oro Blanco (clientes, facturas emitidas/recibidas, viajes con evidencia, empleados y
// vehículos) desde una carpeta de archivos. Idempotente: correrlo dos veces no duplica nada.
//
// Uso:
//   DATABASE_URL=postgresql://… node scripts/importar-reales.mjs <carpeta>               (dry-run: solo muestra)
//   DATABASE_URL=postgresql://… node scripts/importar-reales.mjs <carpeta> --aplicar     (escribe, en una transacción)
//   Si el host de DATABASE_URL no es localhost hace falta además --confirmar-produccion.
//   (Node ≥ 22.18 / 24: importa lib/comprobantes-arca.ts directo. Con Node más viejo: `npx tsx scripts/importar-reales.mjs …`.)
//
// Archivos que reconoce dentro de <carpeta> (recursivo; los datos reales NO van al repo):
//   - CSV/ZIP/XLSX "Mis Comprobantes" de ARCA, emitidos o recibidos (se detecta solo; varios archivos se deduplican).
//     Para comprobantes que solo están en PDF, armar un CSV con los mismos encabezados de ARCA.
//   - XLSX/CSV tipo "Detalle de Ventas" (encabezados FECHA, NUMERO, CLIENTE, ORIGEN, DESTINO, NETO…): evidencia de
//     viaje por factura. Columnas opcionales: CUIT, VIAJES (cantidad, default 1), FUENTE. Líneas que empiezan con # se ignoran.
//     NUMERO acepta "143", "NC - 4", "1-1-167" (tipo-pv-número) o "0001-00000167".
//   - empleados*.csv: legajo;apellido;nombre;cuil;fecha_ingreso;cct;categoria;cbu;fuente
//   - vehiculos*.csv: patente;marca;modelo;anio;tipo;cia_seguro;fuente
//
// Criterio (conservador, no inventa):
//   - Clientes: uno por CUIT (match por dígitos contra los existentes). Si el existente es un placeholder
//     "CLIENTE CUIT …" se le pone la razón social de ARCA y el CUIT en dígitos.
//   - Facturas: clave (movimiento, tipo, PV, número [+ CUIT en recibidas]) normalizada; nunca pisa una existente,
//     solo completa el CAE si faltaba. Notas de crédito como "NDC A" (restan en cuenta corriente).
//   - Viajes: SOLO para filas con origen/destino (Detalle de Ventas o evidencia extra): estado FACTURADO, precio = neto
//     (sin IVA), vinculados por FacturaViaje + Factura.viajeId. Facturas anuladas por una NC del mismo importe no
//     llevan viaje. Si la factura ya tiene el viaje placeholder "Sin registrar" (prisma/seed-migrate-clientes.mjs),
//     se completa ese en vez de crear otro.
//   - Si la evidencia de viaje cita una factura que no está en ningún CSV ni en la DB, la crea sin CAE (para completar).
//   - Empleados por legajo y vehículos por patente: crea los que faltan; en los existentes solo completa campos vacíos.
import fs from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

// ───────────────────────── argumentos y seguridad ─────────────────────────

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const posicionales = args.filter((a) => !a.startsWith("--"));
const conocidos = new Set(["--aplicar", "--dry-run", "--confirmar-produccion", "--help"]);
for (const f of flags) if (!conocidos.has(f)) salir(`Opción desconocida: ${f}`);
if (flags.has("--help") || posicionales.length !== 1) {
  salir("Uso: DATABASE_URL=… node scripts/importar-reales.mjs <carpeta> [--aplicar] [--confirmar-produccion]", 0);
}
if (flags.has("--aplicar") && flags.has("--dry-run")) salir("Elegí --dry-run o --aplicar, no los dos.");
const APLICAR = flags.has("--aplicar");
const CARPETA = path.resolve(posicionales[0]);
if (!fs.existsSync(CARPETA) || !fs.statSync(CARPETA).isDirectory()) salir(`No existe la carpeta ${CARPETA}`);

// DATABASE_URL tiene que venir explícita en el entorno: se lee ANTES de cargar Prisma (que lee .env por su cuenta).
const DB_URL = process.env.DATABASE_URL;
if (!DB_URL || !DB_URL.trim()) salir("DATABASE_URL no está definida. Pasala explícita: DATABASE_URL=postgresql://… node scripts/importar-reales.mjs …");
let HOST;
try {
  HOST = new URL(DB_URL).hostname.replace(/^\[|\]$/g, "");
} catch {
  salir("DATABASE_URL no es una URL válida.");
}
const ES_LOCAL = ["localhost", "127.0.0.1", "::1"].includes(HOST);
if (!ES_LOCAL && !flags.has("--confirmar-produccion")) {
  salir(`DATABASE_URL apunta a ${HOST} (no es localhost). Si es a propósito, agregá --confirmar-produccion.`);
}

function salir(msg, code = 1) {
  (code ? console.error : console.log)(msg);
  process.exit(code);
}

const arca = await import(new URL("../lib/comprobantes-arca.ts", import.meta.url).href);
const { PrismaClient } = await import("@prisma/client");
const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });

// ───────────────────────── utilidades ─────────────────────────

const dig = (s) => String(s ?? "").replace(/\D/g, "");
const r2 = (n) => Math.round(n * 100) / 100;
const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
const pesos = (n) => `$ ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dia = (d) => d.toISOString().slice(0, 10);
const nroFmt = (tipo, pv, nro) => `${tipo} ${String(pv).padStart(4, "0")}-${String(nro).padStart(8, "0")}`;

/** Etiqueta de tipo normalizada ("1", "A", "Factura A", "FAC A" → "FAC A"). */
function tipoNorm(t) {
  const s = String(t ?? "").trim();
  if (/^\d+$/.test(s)) return arca.TIPO_COMPROBANTE[Number(s)] ?? `Tipo ${Number(s)}`;
  if (/^[ABCM]$/i.test(s)) return `FAC ${s.toUpperCase()}`;
  if (/^(FAC|NDC|NDB|REC|LIQ|FCE|TKT)\b/.test(s)) return s;
  return arca.tipoDesdeTexto(s)?.label ?? s;
}
const claveFactura = (mov, tipo, pv, nro, cuit) =>
  `${mov}|${tipoNorm(tipo)}|${Number(dig(pv))}|${Number(dig(nro))}${mov === "recibida" ? `|${dig(cuit)}` : ""}`;

/** "143" | "NC - 4" | "1-1-167" | "0001-00000167" | "FAC A 0001-00000167" → { tipo, pv, nro } */
function parsearNumero(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const nums = s.match(/\d+/g)?.map(Number) ?? [];
  if (!nums.length) return null;
  const u = norm(s);
  const letra = u.match(/(?:^| )([ABCM])(?: |$)/)?.[1] ?? "A";
  let tipo = /(^| )(NC|N C|NCR|CREDITO|NDC)( |$)/.test(u) ? `NDC ${letra}` : /(^| )(ND|N D|DEBITO|NDB)( |$)/.test(u) ? `NDB ${letra}` : `FAC ${letra}`;
  let pv = 1;
  let nro = nums[nums.length - 1];
  if (nums.length === 3) {
    tipo = arca.TIPO_COMPROBANTE[nums[0]] ?? tipo;
    pv = nums[1];
  } else if (nums.length === 2) pv = nums[0];
  return { tipo, pv, nro };
}

function fechaCelda(v) {
  const s = String(v ?? "").trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 864e5); // serial Excel
  return arca.fechaComprobante(s);
}

/** "ROSARIO" → "Rosario, Santa Fe". Lo que no está en la tabla queda como vino (en Título). */
const LUGARES = {
  ROSARIO: "Rosario, Santa Fe",
  CORDOBA: "Córdoba, Córdoba",
  "BUENOS AIRES": "Buenos Aires",
  "RIO SEGUNDO": "Río Segundo, Córdoba",
};
function lugar(v) {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (LUGARES[norm(s)]) return LUGARES[norm(s)];
  if (s.includes(",") || s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s(-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

// ───────────────────────── lectura de archivos ─────────────────────────

/** Entradas de un ZIP (store/deflate) por nombre, con tope de tamaño. Para .xlsx. */
function leerZip(buf, max = 20 * 1024 * 1024) {
  const out = new Map();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error("ZIP inválido");
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < total; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("ZIP inválido (directorio)");
    const metodo = buf.readUInt16LE(p + 10);
    const comp = buf.readUInt32LE(p + 20);
    const desc = buf.readUInt32LE(p + 24);
    const nLen = buf.readUInt16LE(p + 28);
    const xLen = buf.readUInt16LE(p + 30);
    const cLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nombre = buf.subarray(p + 46, p + 46 + nLen).toString("utf8");
    p += 46 + nLen + xLen + cLen;
    if (desc > max) continue;
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const datos = buf.subarray(ini, ini + comp);
    if (metodo === 0) out.set(nombre, Buffer.from(datos));
    else if (metodo === 8) out.set(nombre, inflateRawSync(datos, { maxOutputLength: max }));
  }
  return out;
}

const xmlTexto = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");

/** Primera hoja de un .xlsx como matriz de strings. */
function filasXlsx(buf) {
  const z = leerZip(buf);
  const ss = [];
  const ssXml = z.get("xl/sharedStrings.xml")?.toString("utf8") ?? "";
  for (const m of ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    ss.push(xmlTexto([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")));
  }
  const hoja = [...z.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => dig(a) - dig(b))[0];
  if (!hoja) return [];
  const xml = z.get(hoja).toString("utf8");
  const filas = [];
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const fila = [];
    for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1].match(/\br="([A-Z]+)\d+"/)?.[1] ?? "";
      const col = [...ref].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const t = c[1].match(/\bt="(\w+)"/)?.[1];
      const cuerpo = c[2] ?? "";
      let val = "";
      if (t === "inlineStr") val = xmlTexto([...cuerpo.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(""));
      else {
        const v = cuerpo.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v !== undefined) val = t === "s" ? ss[Number(v)] ?? "" : xmlTexto(v);
      }
      if (col >= 0) fila[col] = val;
    }
    filas.push(Array.from(fila, (x) => x ?? ""));
  }
  return filas.filter((f) => f.some((x) => String(x).trim()));
}

/** Matriz → CSV con ";" (para pasarle una planilla de ARCA en .xlsx al parser de CSV). Fechas seriales → ISO. */
function matrizACsv(filas) {
  const colsFecha = new Set();
  for (const f of filas.slice(0, 5)) f.forEach((c, i) => /^fecha/i.test(String(c).trim()) && colsFecha.add(i));
  return filas
    .map((f) =>
      f
        .map((c, i) => {
          let s = String(c);
          if (colsFecha.has(i) && /^\d{5}(\.\d+)?$/.test(s)) s = dia(fechaCelda(s));
          return `"${s.replace(/"/g, '""')}"`;
        })
        .join(";")
    )
    .join("\n");
}

function listarArchivos(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name.startsWith("~$")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listarArchivos(p));
    else if (/\.(csv|zip|txt|xlsx)$/i.test(e.name)) out.push(p);
  }
  return out.sort();
}

/** Columnas de una tabla de evidencia de viajes (Detalle de Ventas o CSV extra). null si no lo es. */
function encabezadoViajes(filas) {
  for (let i = 0; i < Math.min(10, filas.length); i++) {
    const h = filas[i].map((c) => norm(c));
    const idx = (...alias) => h.findIndex((x) => alias.some((a) => x === a || x.startsWith(`${a} `)));
    const cols = {
      fecha: idx("FECHA"),
      numero: idx("NUMERO", "NRO", "FACTURA", "COMPROBANTE"),
      cliente: idx("CLIENTE", "RAZON SOCIAL"),
      cuit: idx("CUIT"),
      origen: idx("ORIGEN"),
      destino: idx("DESTINO"),
      neto: h.findIndex((x) => x === "NETO" || x === "NETO S IVA" || x === "NETO SIN IVA" || x === "IMPORTE NETO"),
      viajes: idx("VIAJES", "CANTIDAD"),
      fuente: idx("FUENTE"),
    };
    if (cols.origen >= 0 && cols.destino >= 0 && cols.numero >= 0) return { fila: i, cols };
  }
  return null;
}

const leidos = { comprobantes: [], viajes: [], empleados: [], vehiculos: [], ignorados: [] };

function leerTablaSimple(texto) {
  const filas = arca.parsearCsv(texto).filter((f) => !String(f[0] ?? "").trim().startsWith("#"));
  const h = (filas[0] ?? []).map((c) => norm(c).toLowerCase().replace(/ /g, "_"));
  return filas.slice(1).map((f) => Object.fromEntries(h.map((k, i) => [k, String(f[i] ?? "").trim()])));
}

for (const archivo of listarArchivos(CARPETA)) {
  const nombre = path.basename(archivo);
  const rel = path.relative(CARPETA, archivo);
  try {
    const buf = fs.readFileSync(archivo);
    const esXlsx = /\.xlsx$/i.test(nombre);
    if (!esXlsx && /^empleados/i.test(nombre)) {
      leidos.empleados.push(...leerTablaSimple(arca.decodificarTexto(buf)).map((r) => ({ ...r, archivo: rel })));
      continue;
    }
    if (!esXlsx && /^vehiculos/i.test(nombre)) {
      leidos.vehiculos.push(...leerTablaSimple(arca.decodificarTexto(buf)).map((r) => ({ ...r, archivo: rel })));
      continue;
    }
    const matriz = esXlsx ? filasXlsx(buf) : null;
    const texto = esXlsx ? matrizACsv(matriz) : arca.textoDesdeArchivo(buf);
    const tabla = matriz ?? arca.parsearCsv(texto);
    const ev = encabezadoViajes(tabla);
    if (ev) {
      const { cols } = ev;
      const cel = (f, c) => (c >= 0 ? String(f[c] ?? "").trim() : "");
      for (const f of tabla.slice(ev.fila + 1)) {
        if (cel(f, 0).startsWith("#")) continue;
        if (!cel(f, cols.numero) && !cel(f, cols.fecha)) continue;
        leidos.viajes.push({
          archivo: rel,
          fuente: cel(f, cols.fuente) || nombre,
          fecha: fechaCelda(cel(f, cols.fecha)),
          numeroTxt: cel(f, cols.numero),
          comp: parsearNumero(cel(f, cols.numero)),
          cliente: cel(f, cols.cliente),
          cuit: dig(cel(f, cols.cuit)),
          origen: lugar(cel(f, cols.origen)),
          destino: lugar(cel(f, cols.destino)),
          neto: arca.numeroAR(cel(f, cols.neto)),
          viajes: Math.max(1, Number(dig(cel(f, cols.viajes))) || 1),
        });
      }
      continue;
    }
    const p = arca.parsearMisComprobantes(texto);
    for (const f of p.filas) leidos.comprobantes.push({ ...f, movimiento: p.movimiento, archivo: rel });
    for (const e of p.errores) console.warn(`  ⚠ ${rel}: ${e}`);
  } catch (e) {
    leidos.ignorados.push(`${rel}: ${e instanceof Error ? e.message : e}`);
  }
}

// Dedupe de comprobantes entre archivos (el CSV de noviembre y el de diciembre se pisan).
const comprobantes = new Map();
const avisos = [];
for (const c of leidos.comprobantes) {
  const k = claveFactura(c.movimiento, c.tipo, c.puntoVenta, c.numero, c.cuit);
  const prev = comprobantes.get(k);
  if (!prev) comprobantes.set(k, c);
  else {
    if (Math.abs(prev.total - c.total) > 0.01 || prev.cuit !== c.cuit) {
      avisos.push(`${nroFmt(c.tipo, c.puntoVenta, c.numero)} distinto en ${prev.archivo} y ${c.archivo}: se usa el primero`);
    }
    if (!prev.cae && c.cae) prev.cae = c.cae;
  }
}
const emitidas = [...comprobantes.values()].filter((c) => c.movimiento === "emitida");
const recibidas = [...comprobantes.values()].filter((c) => c.movimiento === "recibida");

// ───────────────────────── plan + ejecución ─────────────────────────

const cambios = {
  clientesCrear: 0, clientesActualizar: 0,
  emitidasCrear: 0, recibidasCrear: 0, caeCompletar: 0, facturasSinCae: 0,
  viajesCrear: 0, placeholdersCompletar: 0, vinculos: 0,
  empleadosCrear: 0, empleadosCompletar: 0, vehiculosCrear: 0, vehiculosCompletar: 0,
};
const info = {
  clientesExistentes: 0, facturasExistentes: 0, conflictos: [], viajesExistentes: 0, anuladas: [],
  sinViaje: [], detalle: [], diferencias: [], placeholdersSinEvidencia: [],
};
let simulado = 0;
const idSimulado = () => `(nuevo-${++simulado})`;

async function ejecutar(db) {
  // ── Clientes ──
  const clientes = await db.cliente.findMany({ select: { id: true, nombre: true, cuit: true }, orderBy: { createdAt: "asc" } });
  const porCuit = new Map();
  for (const c of clientes) {
    const d = dig(c.cuit);
    if (d.length !== 11) continue;
    if (porCuit.has(d)) info.diferencias.push(`Clientes duplicados con CUIT ${d}: "${porCuit.get(d).nombre}" y "${c.nombre}" (se usa el primero)`);
    else porCuit.set(d, c);
  }
  const razonPorCuit = new Map();
  for (const f of [...emitidas].sort((a, b) => a.fecha - b.fecha)) if (f.cuit.length === 11) razonPorCuit.set(f.cuit, f.razonSocial);
  for (const v of leidos.viajes) if (v.cuit.length === 11 && !razonPorCuit.has(v.cuit) && v.cliente) razonPorCuit.set(v.cuit, v.cliente.toUpperCase());

  for (const [cuit, razon] of razonPorCuit) {
    const ex = porCuit.get(cuit);
    if (!ex) {
      const data = { nombre: razon, cuit };
      const c = APLICAR ? await db.cliente.create({ data, select: { id: true, nombre: true, cuit: true } }) : { id: idSimulado(), ...data };
      porCuit.set(cuit, c);
      cambios.clientesCrear++;
      info.detalle.push(`+ cliente ${razon} (${cuit})`);
    } else if (/^CLIENTE CUIT\b/i.test(ex.nombre)) {
      if (APLICAR) await db.cliente.update({ where: { id: ex.id }, data: { nombre: razon, cuit } });
      info.detalle.push(`~ cliente "${ex.nombre}" → "${razon}" (CUIT ${cuit} en dígitos)`);
      ex.nombre = razon;
      cambios.clientesActualizar++;
    } else info.clientesExistentes++;
  }

  // ── Facturas ──
  const enDb = await db.factura.findMany({
    select: {
      id: true, movimiento: true, tipo: true, puntoVenta: true, numero: true, cuit: true, cae: true, viajeId: true, fecha: true,
      razonSocial: true, montoNeto: true,
      viajes: { select: { viajeId: true } },
    },
  });
  const facturas = new Map(); // clave → { id, cuit, viajeIds:Set, viajeId, nueva }
  for (const f of enDb) {
    const k = claveFactura(f.movimiento, f.tipo, f.puntoVenta, f.numero, f.cuit);
    if (!facturas.has(k)) facturas.set(k, { ...f, viajeIds: new Set([...(f.viajeId ? [f.viajeId] : []), ...f.viajes.map((x) => x.viajeId)]) });
  }
  for (const c of [...emitidas, ...recibidas]) {
    const k = claveFactura(c.movimiento, c.tipo, c.puntoVenta, c.numero, c.cuit);
    const ex = facturas.get(k);
    if (ex) {
      if (c.movimiento === "emitida" && dig(ex.cuit) && c.cuit && dig(ex.cuit) !== c.cuit) {
        info.conflictos.push(`${nroFmt(c.tipo, c.puntoVenta, c.numero)}: en la DB es de CUIT ${ex.cuit}, en ARCA de ${c.cuit}. No se toca.`);
        continue;
      }
      info.facturasExistentes++;
      if (!ex.cae && c.cae) {
        if (APLICAR) await db.factura.update({ where: { id: ex.id }, data: { cae: c.cae } });
        ex.cae = c.cae;
        cambios.caeCompletar++;
        info.detalle.push(`~ CAE ${c.cae} en ${nroFmt(c.tipo, c.puntoVenta, c.numero)}`);
      }
      continue;
    }
    const data = {
      movimiento: c.movimiento, tipo: c.tipo, puntoVenta: c.puntoVenta, numero: c.numero, fecha: c.fecha, cuit: c.cuit,
      razonSocial: c.razonSocial, montoNeto: c.montoNeto, iva: c.iva, otrosTributos: c.otrosTributos, total: c.total,
      cae: c.cae, origen: "csv",
    };
    const nueva = APLICAR ? await db.factura.create({ data, select: { id: true } }) : { id: idSimulado() };
    facturas.set(k, { ...data, id: nueva.id, viajeId: null, viajeIds: new Set(), nueva: true });
    if (c.movimiento === "emitida") cambios.emitidasCrear++;
    else cambios.recibidasCrear++;
  }

  // ── Viajes (solo con evidencia de origen/destino) ──
  // Facturas anuladas: en la evidencia, una NC del mismo cliente y mismo neto anula a la factura.
  const anuladas = new Set();
  const ncs = leidos.viajes.filter((v) => v.comp?.tipo.startsWith("NDC"));
  for (const v of leidos.viajes) {
    if (!v.comp || v.comp.tipo.startsWith("NDC")) continue;
    const nc = ncs.find((n) => norm(n.cliente) === norm(v.cliente) && n.neto !== null && v.neto !== null && Math.abs(Math.abs(n.neto) - v.neto) < 0.01);
    if (nc) {
      anuladas.add(claveFactura("emitida", v.comp.tipo, v.comp.pv, v.comp.nro));
      ncs.splice(ncs.indexOf(nc), 1);
      info.anuladas.push(`${nroFmt(v.comp.tipo, v.comp.pv, v.comp.nro)} ${v.cliente} ${pesos(v.neto)} anulada por NC "${nc.numeroTxt}" (${nc.archivo})`);
    }
  }
  const placeholder = async (id) => {
    if (String(id).startsWith("(nuevo")) return null;
    const v = await db.viaje.findUnique({ where: { id }, select: { id: true, origen: true, destino: true, estado: true } });
    return v && v.origen === "Sin registrar" && v.destino === "Sin registrar" ? v : null;
  };
  const conEvidencia = new Set();
  for (const v of leidos.viajes) {
    if (!v.comp) {
      avisos.push(`${v.archivo}: número "${v.numeroTxt}" no reconocido`);
      continue;
    }
    if (v.comp.tipo.startsWith("NDC")) continue;
    const k = claveFactura("emitida", v.comp.tipo, v.comp.pv, v.comp.nro);
    const nombre = nroFmt(v.comp.tipo, v.comp.pv, v.comp.nro);
    conEvidencia.add(k);
    if (anuladas.has(k)) continue;
    if (!v.origen || !v.destino) {
      avisos.push(`${nombre}: falta origen o destino en ${v.archivo}`);
      continue;
    }
    let f = facturas.get(k);
    if (!f) {
      // Factura citada por la evidencia que no está en ARCA ni en la DB: se crea sin CAE para completar.
      if (v.cuit.length !== 11 || v.neto === null || !v.fecha) {
        avisos.push(`${nombre}: no está en ARCA ni en la DB y la evidencia no trae CUIT/neto/fecha para crearla`);
        continue;
      }
      const neto = r2(v.neto);
      const data = {
        movimiento: "emitida", tipo: v.comp.tipo, puntoVenta: String(v.comp.pv).padStart(4, "0"), numero: String(v.comp.nro).padStart(8, "0"),
        fecha: v.fecha, cuit: v.cuit, razonSocial: razonPorCuit.get(v.cuit) ?? v.cliente.toUpperCase(), montoNeto: neto,
        iva: r2(neto * 0.21), otrosTributos: 0, total: r2(neto * 1.21), cae: null, origen: "manual",
      };
      const nueva = APLICAR ? await db.factura.create({ data, select: { id: true } }) : { id: idSimulado() };
      f = { ...data, id: nueva.id, viajeId: null, viajeIds: new Set(), nueva: true };
      facturas.set(k, f);
      cambios.facturasSinCae++;
      info.detalle.push(`+ factura ${nombre} SIN CAE (completar): ${data.razonSocial} neto ${pesos(neto)} — ${v.fuente}`);
    }
    if (f.movimiento !== "emitida") continue;
    if (v.cuit && dig(f.cuit) && v.cuit !== dig(f.cuit)) {
      avisos.push(`${nombre}: la evidencia dice CUIT ${v.cuit} y la factura ${f.cuit}. Sin viaje.`);
      continue;
    }
    if (v.neto !== null && Math.abs(v.neto - f.montoNeto) > 1) {
      avisos.push(`${nombre}: neto ${pesos(v.neto)} en ${v.archivo} vs ${pesos(f.montoNeto)} en la factura. Sin viaje.`);
      continue;
    }
    const clienteRel = porCuit.get(dig(f.cuit)) ?? null;
    const precio = r2(f.montoNeto / v.viajes);
    const notas = `Cargado desde ${v.fuente} (factura ${nombre})`;
    const datosViaje = {
      origen: v.origen, destino: v.destino, precio, precioConIva: false, notas,
    };
    // Viajes ya vinculados: placeholders "Sin registrar" se completan; los reales cuentan como hechos.
    let faltan = v.viajes;
    for (const id of f.viajeIds) {
      const ph = await placeholder(id);
      if (ph && faltan > 0) {
        // Si el placeholder estaba archivado (scripts/archivar-placeholders.mjs), al completarlo vuelve a ser un viaje.
        if (APLICAR) await db.viaje.update({ where: { id }, data: { ...datosViaje, archivado: false, archivadoMotivo: null } });
        cambios.placeholdersCompletar++;
        info.detalle.push(`~ viaje placeholder de ${nombre} → ${v.origen} → ${v.destino}, ${pesos(precio)} + IVA`);
        faltan--;
      } else if (!ph) {
        faltan--;
        info.viajesExistentes++;
      }
    }
    const nuevos = [];
    for (let i = 0; i < faltan; i++) {
      const data = {
        estado: "FACTURADO", fecha: f.fecha ?? v.fecha, ...datosViaje,
        cliente: clienteRel?.nombre ?? f.razonSocial, clienteId: clienteRel?.id ?? null,
      };
      if (APLICAR) {
        const nv = await db.viaje.create({ data, select: { id: true } });
        nuevos.push(nv.id);
      } else nuevos.push(idSimulado());
      cambios.viajesCrear++;
      info.detalle.push(`+ viaje ${dia(data.fecha)} ${data.cliente}: ${v.origen} → ${v.destino} ${pesos(precio)} + IVA (${nombre})`);
    }
    // Vínculos: FacturaViaje por cada viaje (también los placeholders, que solo tenían viajeId) y viajeId al primero.
    const todos = [...f.viajeIds, ...nuevos];
    if (APLICAR && todos.length) {
      const yaPuente = new Set(
        (await db.facturaViaje.findMany({ where: { facturaId: f.id }, select: { viajeId: true } })).map((x) => x.viajeId)
      );
      const faltanPuente = todos.filter((id) => !yaPuente.has(id));
      if (faltanPuente.length) {
        await db.facturaViaje.createMany({ data: faltanPuente.map((viajeId) => ({ facturaId: f.id, viajeId })), skipDuplicates: true });
        cambios.vinculos += faltanPuente.length;
      }
      if (!f.viajeId) await db.factura.update({ where: { id: f.id }, data: { viajeId: todos[0] } });
    } else if (!APLICAR) {
      const yaPuente = f.nueva ? new Set() : new Set((await db.facturaViaje.findMany({ where: { facturaId: f.id }, select: { viajeId: true } })).map((x) => x.viajeId));
      cambios.vinculos += todos.filter((id) => !yaPuente.has(id)).length;
    }
    f.viajeId = f.viajeId ?? todos[0];
    for (const id of nuevos) f.viajeIds.add(id);
  }

  // Facturas emitidas sin evidencia de viaje (para que el dueño complete) y placeholders que quedan.
  for (const [k, f] of facturas) {
    if (f.movimiento !== "emitida" || /^NDC/.test(tipoNorm(f.tipo))) continue;
    if (conEvidencia.has(k)) continue;
    const reales = [];
    for (const id of f.viajeIds) if (!(await placeholder(id))) reales.push(id);
    const tienePh = f.viajeIds.size > reales.length;
    if (reales.length) continue;
    const enArca = emitidas.find((c) => claveFactura("emitida", c.tipo, c.puntoVenta, c.numero) === k);
    const anuladaPorNc = enArca && emitidas.find((n) => /^NDC/.test(n.tipo) && n.cuit === enArca.cuit && Math.abs(n.montoNeto - enArca.montoNeto) < 0.01 && Math.abs(n.fecha - enArca.fecha) <= 10 * 864e5);
    info.sinViaje.push({
      fecha: f.fecha, nombre: nroFmt(tipoNorm(f.tipo), Number(dig(f.puntoVenta)), Number(dig(f.numero))), razon: f.razonSocial, neto: f.montoNeto,
      nota: [anuladaPorNc ? `anulada por ${nroFmt(anuladaPorNc.tipo, Number(anuladaPorNc.puntoVenta), Number(anuladaPorNc.numero))}` : "", tienePh ? "tiene viaje placeholder 'Sin registrar'" : ""].filter(Boolean).join("; "),
    });
  }
  info.sinViaje.sort((a, b) => a.fecha - b.fecha);

  // ── Empleados ──
  const empleados = await db.empleado.findMany({ select: { id: true, legajo: true, nombre: true, apellido: true, cuit: true, cbu: true, fechaIngreso: true, cct: true, categoria: true } });
  for (const e of leidos.empleados) {
    if (!e.legajo || !e.nombre) continue;
    const ex = empleados.find((x) => x.legajo === e.legajo) ?? (dig(e.cuil) ? empleados.find((x) => dig(x.cuit) === dig(e.cuil)) : undefined);
    const datos = {
      cuit: e.cuil || null, cbu: dig(e.cbu) || null, fechaIngreso: e.fecha_ingreso ? fechaCelda(e.fecha_ingreso) : null,
      cct: e.cct || null, categoria: e.categoria || null,
    };
    const quien = `${e.apellido}, ${e.nombre} (legajo ${e.legajo})`;
    if (!ex) {
      const data = { legajo: e.legajo, nombre: e.nombre, apellido: e.apellido || null, activo: true, ...datos };
      if (APLICAR) await db.empleado.create({ data });
      cambios.empleadosCrear++;
      info.detalle.push(`+ empleado ${quien} — ${e.fuente || e.archivo}`);
      continue;
    }
    if (ex.legajo !== e.legajo) info.diferencias.push(`Empleado ${quien}: ya existe con legajo ${ex.legajo} (mismo CUIL)`);
    const completar = {};
    for (const [campo, val] of Object.entries(datos)) {
      if (val === null) continue;
      const actual = ex[campo];
      const igual = actual instanceof Date ? dia(actual) === dia(val) : campo === "cuit" || campo === "cbu" ? dig(actual) === dig(val) : actual === val;
      if (actual === null || actual === undefined || actual === "") completar[campo] = val;
      else if (!igual) info.diferencias.push(`Empleado ${quien}: ${campo} en la DB "${actual instanceof Date ? dia(actual) : actual}" ≠ archivo "${val instanceof Date ? dia(val) : val}" (no se pisa)`);
    }
    if (Object.keys(completar).length) {
      if (APLICAR) await db.empleado.update({ where: { id: ex.id }, data: completar });
      cambios.empleadosCompletar++;
      info.detalle.push(`~ empleado ${quien}: completa ${Object.keys(completar).join(", ")}`);
    }
  }

  // ── Vehículos ──
  for (const v of leidos.vehiculos) {
    const patente = String(v.patente ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!patente || !v.marca || !v.modelo) continue;
    const ex = await db.vehiculo.findUnique({ where: { patente }, select: { id: true, anio: true, ciaSeguro: true, marca: true, modelo: true } });
    const anio = Number(dig(v.anio)) || null;
    if (!ex) {
      const data = { patente, marca: v.marca, modelo: v.modelo, anio, tipo: v.tipo || "Camión", ciaSeguro: v.cia_seguro || null, activo: true };
      if (APLICAR) await db.vehiculo.create({ data });
      cambios.vehiculosCrear++;
      info.detalle.push(`+ vehículo ${patente} ${v.marca} ${v.modelo}${anio ? ` (${anio})` : ""} — ${v.fuente || v.archivo}`);
      continue;
    }
    const completar = {};
    if (!ex.anio && anio) completar.anio = anio;
    if (!ex.ciaSeguro && v.cia_seguro) completar.ciaSeguro = v.cia_seguro;
    if (Object.keys(completar).length) {
      if (APLICAR) await db.vehiculo.update({ where: { id: ex.id }, data: completar });
      cambios.vehiculosCompletar++;
      info.detalle.push(`~ vehículo ${patente}: completa ${Object.keys(completar).join(", ")}`);
    }
  }
}

console.log(`Importar datos reales — ${APLICAR ? "APLICAR (escribe)" : "DRY-RUN (no escribe nada)"} — DB ${HOST}${ES_LOCAL ? " (local)" : " (REMOTA)"}`);
console.log(`Carpeta: ${CARPETA}`);
console.log(
  `Leído: ${emitidas.length} emitidas, ${recibidas.length} recibidas (de ${leidos.comprobantes.length} filas), ` +
    `${leidos.viajes.length} filas de evidencia de viajes, ${leidos.empleados.length} empleados, ${leidos.vehiculos.length} vehículos`
);
for (const i of leidos.ignorados) console.log(`  · ignorado ${i}`);

try {
  if (APLICAR) await prisma.$transaction((tx) => ejecutar(tx), { timeout: 10 * 60_000, maxWait: 60_000 });
  else await ejecutar(prisma);
} finally {
  await prisma.$disconnect();
}

// ───────────────────────── reporte ─────────────────────────

const porMes = new Map();
for (const f of emitidas) {
  const m = dia(f.fecha).slice(0, 7);
  const s = arca.esNotaCredito(f.tipo) ? -1 : 1;
  const a = porMes.get(m) ?? { n: 0, nc: 0, neto: 0, total: 0 };
  if (s < 0) a.nc++;
  else a.n++;
  a.neto += s * f.montoNeto;
  a.total += s * f.total;
  porMes.set(m, a);
}
console.log("\nFacturado por mes (emitidas en los archivos de ARCA; NC restan):");
let tn = 0;
let tt = 0;
for (const [m, a] of [...porMes].sort()) {
  console.log(`  ${m}  ${String(a.n).padStart(2)} fact${a.nc ? ` ${a.nc} NC` : "     "}  neto ${pesos(r2(a.neto)).padStart(18)}  total ${pesos(r2(a.total)).padStart(18)}`);
  tn += a.neto;
  tt += a.total;
}
console.log(`  TOTAL              neto ${pesos(r2(tn)).padStart(18)}  total ${pesos(r2(tt)).padStart(18)}`);

const v = APLICAR ? "" : " (se haría)";
console.log(`\nCambios${v}:`);
console.log(`  clientes: ${cambios.clientesCrear} nuevos, ${cambios.clientesActualizar} actualizados, ${info.clientesExistentes} ya estaban`);
console.log(`  facturas: ${cambios.emitidasCrear} emitidas + ${cambios.recibidasCrear} recibidas nuevas, ${cambios.facturasSinCae} sin CAE (a completar), ${cambios.caeCompletar} CAE completados, ${info.facturasExistentes} ya estaban`);
console.log(`  viajes: ${cambios.viajesCrear} nuevos, ${cambios.placeholdersCompletar} placeholders completados, ${info.viajesExistentes} ya estaban; ${cambios.vinculos} vínculos factura↔viaje`);
console.log(`  empleados: ${cambios.empleadosCrear} nuevos, ${cambios.empleadosCompletar} completados · vehículos: ${cambios.vehiculosCrear} nuevos, ${cambios.vehiculosCompletar} completados`);
const total = Object.values(cambios).reduce((s, n) => s + n, 0);
console.log(`  TOTAL CAMBIOS${v}: ${total}`);

if (info.detalle.length) {
  console.log("\nDetalle:");
  for (const d of info.detalle) console.log(`  ${d}`);
}
if (info.anuladas.length) {
  console.log("\nFacturas anuladas por NC (sin viaje):");
  for (const a of info.anuladas) console.log(`  ${a}`);
}
console.log(`\nFacturas emitidas SIN viaje (sin origen/destino conocido, ${info.sinViaje.length}) — para que el dueño complete:`);
for (const s of info.sinViaje) console.log(`  ${dia(s.fecha)}  ${s.nombre}  ${s.razon.padEnd(32)} neto ${pesos(s.neto).padStart(16)}${s.nota ? `  (${s.nota})` : ""}`);
const problemas = [...avisos, ...info.conflictos, ...info.diferencias];
if (problemas.length) {
  console.log("\nAvisos:");
  for (const a of problemas) console.log(`  ⚠ ${a}`);
}
