// Alta rápida de viajes por voz / texto pegado: lógica pura (sin prisma ni red) para el parser
// heurístico, el matching contra clientes/choferes/vehículos y los defaults.
// Se testea con `npx tsx scripts/test-viaje-rapido.mts`.
import { PROVINCIAS, TIPOS_CARGA } from "./constants";
import { normalizarContenedor, normalizarTexto } from "./tarifas-calculo";

export { normalizarTexto };

// ─── Tipos ───────────────────────────────────────────────────────────────────

export type ClienteCat = { id: string; nombre: string; empresa: string | null; cuit: string | null };
export type EmpleadoCat = { id: string; nombre: string; apellido: string | null; activo: boolean; vehiculoId: string | null };
export type VehiculoCat = { id: string; patente: string; marca: string; modelo: string; tipo: string; activo: boolean };
export type Catalogo = { clientes: ClienteCat[]; empleados: EmpleadoCat[]; vehiculos: VehiculoCat[] };

/** Un borrador de viaje (o de N viajes iguales si `cantidad` > 1) listo para confirmar. */
export type Borrador = {
  cantidad: number;
  clienteId: string | null;
  /** Nombre a mostrar / guardar en Viaje.cliente (empresa o nombre del cliente, o lo que se dijo). */
  cliente: string | null;
  cuit: string | null;
  origen: string | null; // provincia (valor de PROVINCIAS)
  origenLocalidad: string | null;
  destino: string | null; // provincia
  destinoLocalidad: string | null;
  fecha: string | null; // AAAA-MM-DD
  precio: number | null;
  precioConIva: boolean;
  precioFuente: "texto" | "tarifa" | null;
  empleadoId: string | null;
  vehiculoId: string | null;
  tipoCarga: string;
  tipoContenedor: string | null;
  contenedorNum: string | null;
  notas: string | null;
  avisos: string[];
};

export const MAX_CANTIDAD = 20;
export const ORIGEN_DEFAULT = { provincia: "Santa Fe", localidad: "Rosario" };
export const LINK_CHOFER_BASE = "https://www.transporteoroblanco.com/chofer/";

export function borradorVacio(): Borrador {
  return {
    cantidad: 1,
    clienteId: null,
    cliente: null,
    cuit: null,
    origen: null,
    origenLocalidad: null,
    destino: null,
    destinoLocalidad: null,
    fecha: null,
    precio: null,
    precioConIva: false,
    precioFuente: null,
    empleadoId: null,
    vehiculoId: null,
    tipoCarga: "Carga General",
    tipoContenedor: null,
    contenedorNum: null,
    notas: null,
    avisos: [],
  };
}

/** Campos obligatorios que faltan para poder crear (nombres de campo del borrador). */
export function camposFaltantes(b: Borrador): ("cliente" | "origen" | "destino")[] {
  const f: ("cliente" | "origen" | "destino")[] = [];
  if (!b.clienteId && !b.cliente?.trim()) f.push("cliente");
  if (!b.origen) f.push("origen");
  if (!b.destino) f.push("destino");
  return f;
}

/** Campos opcionales vacíos que conviene completar (se resaltan, no bloquean). */
export function camposSugeridos(b: Borrador): ("fecha" | "precio" | "chofer" | "vehiculo")[] {
  const f: ("fecha" | "precio" | "chofer" | "vehiculo")[] = [];
  if (!b.fecha) f.push("fecha");
  if (b.precio == null) f.push("precio");
  if (!b.empleadoId) f.push("chofer");
  if (!b.vehiculoId) f.push("vehiculo");
  return f;
}

// ─── Utilidades ──────────────────────────────────────────────────────────────

const soloDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** "23352501409" → "23-35250140-9". */
export function formatearCuit(c: string | null | undefined): string {
  const d = soloDigitos(c);
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : d;
}

export function normalizarPatente(s: string | null | undefined): string {
  return (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** true si `frase` (ya normalizada) aparece como palabra/s completa/s dentro de `texto` (normalizado). */
function contiene(texto: string, frase: string): boolean {
  return !!frase && ` ${texto} `.includes(` ${frase} `);
}

/** Fecha de hoy en Argentina como AAAA-MM-DD. */
export function hoyArgentina(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
}

/** true si `s` es AAAA-MM-DD y esa fecha existe ("2026-13-01" y "2026-02-30" no). */
export function fechaISOValida(s: string | null | undefined): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  if (!m) return false;
  const [y, mes, d] = [+m[1], +m[2], +m[3]];
  const f = new Date(Date.UTC(y, mes - 1, d));
  return f.getUTCFullYear() === y && f.getUTCMonth() === mes - 1 && f.getUTCDate() === d;
}

function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function fechaValida(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

// ─── Números en palabras ─────────────────────────────────────────────────────

const PALABRAS_NUM: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28,
  veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80,
  noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600,
  setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
};
const MILLON = new Set(["millon", "millones", "palo", "palos"]);
const MIL = new Set(["mil", "lucas", "luca"]);

/** Número de un token: palabra ("tres") o dígitos cortos ("3", "1,5"). */
function valorToken(t: string): number | null {
  if (t in PALABRAS_NUM) return PALABRAS_NUM[t];
  if (/^\d{1,3}$/.test(t)) return parseInt(t, 10);
  return null;
}

/**
 * Convierte una secuencia de palabras numéricas a número. Entiende el uso coloquial:
 * "un millón cuatrocientos" = 1.400.000, "un millón y medio" = 1.500.000, "ochocientas lucas" = 800.000.
 * Devuelve null si no hay ningún número.
 */
export function palabrasANumero(texto: string): number | null {
  const tokens = normalizarTexto(texto).split(" ").filter(Boolean);
  let millones = 0;
  let miles = 0;
  let cur = 0;
  let algo = false;
  let ultimoMillon = false;
  let milDespuesDeMillon = false;
  let curDespuesDeMillon = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const v = valorToken(t);
    if (v !== null) {
      cur += v;
      algo = true;
      if (ultimoMillon || millones > 0) curDespuesDeMillon = true;
      continue;
    }
    if (MIL.has(t)) {
      miles += (cur || 1) * 1000;
      cur = 0;
      algo = true;
      if (millones > 0) milDespuesDeMillon = true;
      continue;
    }
    if (MILLON.has(t)) {
      millones += (miles + cur || 1) * 1_000_000;
      miles = 0;
      cur = 0;
      algo = true;
      ultimoMillon = true;
      continue;
    }
    if (t === "medio" && millones > 0 && tokens[i - 1] === "y") {
      millones += 500_000;
      continue;
    }
    if (t === "y") continue;
    return null; // palabra que no es número
  }
  if (!algo) return null;
  // "un millón cuatrocientos" → los cientos después del millón son miles.
  if (millones > 0 && !milDespuesDeMillon && curDespuesDeMillon && cur > 0 && cur < 1000) {
    cur *= 1000;
  }
  return millones + miles + cur;
}

// ─── Extracción heurística ───────────────────────────────────────────────────

const RE_CUIT = /\b(20|23|24|27|30|33|34)[-\s.]?(\d{8})[-\s.]?(\d)\b/g;
const RE_FECHA_NUM = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/g;
const RE_PATENTE = /\b([a-z]{2}\s?-?\d{3}\s?-?[a-z]{2}|[a-z]{3}\s?-?\d{3})\b/gi;
const RE_CONTENEDOR_NUM = /\b([a-z]{4})\s?-?(\d{6})\s?-?(\d)\b/gi;

/** CUITs mencionados (11 dígitos). */
export function extraerCuits(texto: string): string[] {
  return [...texto.matchAll(RE_CUIT)].map((m) => `${m[1]}${m[2]}${m[3]}`);
}

export function extraerPatentes(texto: string): string[] {
  return [...texto.matchAll(RE_PATENTE)].map((m) => normalizarPatente(m[1]));
}

export function extraerContenedorNum(texto: string): string | null {
  const m = RE_CONTENEDOR_NUM.exec(texto);
  RE_CONTENEDOR_NUM.lastIndex = 0;
  return m ? `${m[1]}${m[2]}${m[3]}`.toUpperCase() : null;
}

/** Tipo de contenedor si se menciona ("40 HC", "un 20", "40'", "contenedor de 40"). */
export function extraerTipoContenedor(texto: string): string | null {
  const t = texto.toLowerCase();
  const conSufijo = t.match(/\b(20|40|45)\s*'?\s*(hc|hq|dv|st|std|gp|rf|rh|ot|fr|nor)\b/);
  if (conSufijo) return normalizarContenedor(conSufijo[1] + conSufijo[2]);
  const hk = t.match(/\bhk\s?40\b/);
  if (hk) return "HK40";
  const pies = t.match(/\b(20|40|45)\s*(?:'|pies\b|ft\b)/) ?? t.match(/\bcontenedor(?:es)?\s+(?:de\s+)?(20|40|45)\b/);
  if (pies) return normalizarContenedor(pies[1]);
  return null;
}

const UNIDADES_VIAJE = "viajes?|fletes?|fc|fcs|facturas?|camion(?:es)?|contenedores|equipos?|cargas?|servicios?|vueltas?";

/** Cantidad de viajes: "3 Fc", "tres viajes", "x3". 1 si no se dice. */
export function extraerCantidad(texto: string): number {
  const n = normalizarTexto(texto);
  const m = n.match(new RegExp(`\\b(\\d{1,2}|${Object.keys(PALABRAS_NUM).join("|")})\\s+(?:${UNIDADES_VIAJE})\\b`));
  let c = m ? valorToken(m[1]) : null;
  if (c === null) {
    const x = n.match(/\bx\s?(\d{1,2})\b/);
    if (x) c = parseInt(x[1], 10);
  }
  if (!c || c < 1) return 1;
  return Math.min(c, MAX_CANTIDAD);
}

/** "más IVA" → false (precio neto), "con IVA" / "IVA incluido" / "final" → true, si no null. */
export function extraerIva(texto: string): boolean | null {
  const n = normalizarTexto(texto.replace(/\+\s*iva/gi, " mas iva "));
  if (/\bmas (el )?iva\b|\bneto\b|\bsin iva\b/.test(n)) return false;
  if (/\b(con|incluye|incluido) (el )?iva\b|\biva incluido\b|\bfinal\b/.test(n)) return true;
  return null;
}

/** Quita del texto lo que no es un monto (CUIT, fechas, patentes, contenedores). */
function sinRuido(texto: string): string {
  return texto
    .replace(RE_CUIT, " ")
    .replace(RE_CONTENEDOR_NUM, " ")
    .replace(RE_FECHA_NUM, " ")
    .replace(/\b[a-z]{2}\s?-?\d{3}\s?-?[a-z]{2}\b/gi, " ");
}

/**
 * Monto en pesos: "1.400.000", "$ 1400000", "1,4 millones", "850 mil", "un millón cuatrocientos".
 * Devuelve el mayor monto plausible (≥ 1.000) o null.
 */
export function extraerMonto(texto: string): number | null {
  let t = sinRuido(texto.toLowerCase());
  const montos: number[] = [];
  const tomar = (re: RegExp, f: (m: RegExpMatchArray) => number | null) => {
    t = t.replace(re, (...args) => {
      const v = f(args as unknown as RegExpMatchArray);
      if (v !== null && Number.isFinite(v)) montos.push(v);
      return " ";
    });
  };
  const flotante = (s: string) => parseFloat(s.replace(",", "."));
  // 1,4 millones / 1.5 palos / 2M
  tomar(/(\d+(?:[.,]\d+)?)\s*(?:millones|millón|millon|palos?|m)(?![a-záéíóú])/g, (m) => flotante(m[1]) * 1_000_000);
  // 850 mil / 850k / 850 lucas
  tomar(/(\d+(?:[.,]\d+)?)\s*(?:mil|k|lucas)(?![a-záéíóú])/g, (m) => flotante(m[1]) * 1000);
  // 1.400.000 / 1.400.000,50 / $ 1 400 000
  tomar(/\$?\s*(\d{1,3}(?:[.\s]\d{3})+)(?:,(\d{1,2}))?(?!\d)/g, (m) =>
    parseFloat(m[1].replace(/[.\s]/g, "") + (m[2] ? `.${m[2]}` : ""))
  );
  // $1400000 / 1400000
  tomar(/\$\s*(\d+)(?:,(\d{1,2}))?|\b(\d{5,9})\b/g, (m) => parseFloat(m[1] ?? m[3]));

  // Montos dichos en palabras (lo que dicta el reconocimiento de voz).
  const tokens = normalizarTexto(t).split(" ").filter(Boolean);
  const esNumerico = (x: string) =>
    valorToken(x) !== null || MIL.has(x) || MILLON.has(x) || x === "y" || x === "medio";
  for (let i = 0; i < tokens.length; i++) {
    if (!esNumerico(tokens[i]) || tokens[i] === "y") continue;
    let j = i;
    while (j < tokens.length && esNumerico(tokens[j])) j++;
    let run = tokens.slice(i, j);
    while (run.length && run[run.length - 1] === "y") run = run.slice(0, -1);
    if (run.some((x) => MIL.has(x) || MILLON.has(x))) {
      const v = palabrasANumero(run.join(" "));
      if (v !== null) montos.push(v);
    }
    i = j;
  }
  const plausibles = montos.filter((m) => m >= 1000 && m < 1e10);
  return plausibles.length ? Math.round(Math.max(...plausibles) * 100) / 100 : null;
}

const DIAS_SEMANA = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/**
 * Fecha del viaje a partir de "hoy", "mañana", "pasado mañana", "el lunes", "15/12", "el 20",
 * "20 de diciembre". `hoy` en AAAA-MM-DD (hora argentina). Devuelve AAAA-MM-DD o null.
 */
export function extraerFecha(texto: string, hoy: string): string | null {
  const n = normalizarTexto(texto);
  const [hy, hm] = hoy.split("-").map(Number);

  const num = texto.replace(RE_CUIT, " ").match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (num) {
    const d = +num[1];
    const m = +num[2];
    let y = num[3] ? +num[3] : hy;
    if (y < 100) y += 2000;
    let f = fechaValida(y, m, d);
    if (f && !num[3] && f < hoy) f = fechaValida(y + 1, m, d);
    if (f) return f;
  }
  const deMes = n.match(new RegExp(`\\b(\\d{1,2})\\s+de\\s+(${MESES.join("|")})\\b`));
  if (deMes) {
    const m = MESES.indexOf(deMes[2]) + 1;
    let f = fechaValida(hy, m, +deMes[1]);
    if (f && f < hoy) f = fechaValida(hy + 1, m, +deMes[1]);
    if (f) return f;
  }
  if (/\bpasado manana\b/.test(n)) return sumarDias(hoy, 2);
  // "mañana" como día; "a la mañana" / "por la mañana" / "esta mañana" no cuentan.
  if (/\bmanana\b/.test(n.replace(/\b(?:a|por|de|en) la manana\b|\besta manana\b/g, " "))) return sumarDias(hoy, 1);
  if (/\bhoy\b|\besta manana\b|\besta tarde\b/.test(n)) return hoy;
  const dia = n.match(new RegExp(`\\b(${DIAS_SEMANA.join("|")})\\b`));
  if (dia) {
    const actual = new Date(`${hoy}T00:00:00Z`).getUTCDay();
    let delta = (DIAS_SEMANA.indexOf(dia[1]) - actual + 7) % 7;
    if (delta === 0) delta = 7; // "el lunes" dicho un lunes = el próximo
    return sumarDias(hoy, delta);
  }
  const elDia = n.match(/\bel (\d{1,2})\b(?!\s*(?:viajes?|fletes?|de \d))/);
  if (elDia) {
    const d = +elDia[1];
    let f = fechaValida(hy, hm, d);
    if (f && f < hoy) f = hm === 12 ? fechaValida(hy + 1, 1, d) : fechaValida(hy, hm + 1, d);
    if (f) return f;
  }
  return null;
}

/** Tipo de carga por palabras clave (valor de TIPOS_CARGA). */
export function extraerTipoCarga(texto: string, hayContenedor: boolean): string {
  const n = normalizarTexto(texto);
  const reglas: [RegExp, string][] = [
    [/\brefrigerad|\breefer\b|\bfrigorific|\bcongelad/, "Refrigerada"],
    [/\bpeligros|\bimo\b/, "Peligrosa"],
    [/\bgranel liquido|\bliquido|\bcisterna/, "Granel Líquido"],
    [/\bgranel|\bcereal|\bsoja\b|\bmaiz\b|\btrigo\b/, "Granel Sólido"],
    [/\bsobredimension|\bcarga especial\b/, "Sobredimensionada"],
    [/\bauto(s|moviles)\b/, "Automóviles"],
    [/\bmateriales\b|\bcemento\b|\bladrillos?\b|\bhierros?\b/, "Materiales de Construcción"],
    [/\bimpo\b|\bexpo\b|\bimportacion\b|\bexportacion\b|\bpuerto\b/, "Puerto / Import / Export"],
    [/\bcontenedor|\bconteiner|\bcontainer/, "Contenedor"],
  ];
  for (const [re, tipo] of reglas) if (re.test(n)) return tipo;
  return hayContenedor ? "Contenedor" : "Carga General";
}

// ─── Lugares ─────────────────────────────────────────────────────────────────

export const PROVINCIAS_VALIDAS = PROVINCIAS.filter((p) => !p.startsWith("—"));

type Lugar = { provincia: string; localidad: string | null };

/** Localidades frecuentes → provincia. Clave normalizada; valor [provincia, nombre lindo]. */
const LOCALIDADES: Record<string, [string, string]> = {
  rosario: ["Santa Fe", "Rosario"],
  "san lorenzo": ["Santa Fe", "San Lorenzo"],
  "puerto san martin": ["Santa Fe", "Puerto General San Martín"],
  "puerto general san martin": ["Santa Fe", "Puerto General San Martín"],
  timbues: ["Santa Fe", "Timbúes"],
  "villa gobernador galvez": ["Santa Fe", "Villa Gobernador Gálvez"],
  "arroyo seco": ["Santa Fe", "Arroyo Seco"],
  rafaela: ["Santa Fe", "Rafaela"],
  "venado tuerto": ["Santa Fe", "Venado Tuerto"],
  reconquista: ["Santa Fe", "Reconquista"],
  "santo tome": ["Santa Fe", "Santo Tomé"],
  funes: ["Santa Fe", "Funes"],
  roldan: ["Santa Fe", "Roldán"],
  casilda: ["Santa Fe", "Casilda"],
  "canada de gomez": ["Santa Fe", "Cañada de Gómez"],
  "general lagos": ["Santa Fe", "General Lagos"],
  "san nicolas": ["Buenos Aires", "San Nicolás"],
  ramallo: ["Buenos Aires", "Ramallo"],
  "san pedro": ["Buenos Aires", "San Pedro"],
  zarate: ["Buenos Aires", "Zárate"],
  campana: ["Buenos Aires", "Campana"],
  pilar: ["Buenos Aires", "Pilar"],
  "la plata": ["Buenos Aires", "La Plata"],
  "mar del plata": ["Buenos Aires", "Mar del Plata"],
  "bahia blanca": ["Buenos Aires", "Bahía Blanca"],
  necochea: ["Buenos Aires", "Necochea"],
  quequen: ["Buenos Aires", "Quequén"],
  "dock sud": ["Buenos Aires", "Dock Sud"],
  ezeiza: ["Buenos Aires", "Ezeiza"],
  pergamino: ["Buenos Aires", "Pergamino"],
  junin: ["Buenos Aires", "Junín"],
  "puerto de buenos aires": ["Ciudad Autónoma de Buenos Aires", "Puerto de Buenos Aires"],
  "rio segundo": ["Córdoba", "Río Segundo"],
  "rio tercero": ["Córdoba", "Río Tercero"],
  "rio cuarto": ["Córdoba", "Río Cuarto"],
  "villa maria": ["Córdoba", "Villa María"],
  "san francisco": ["Córdoba", "San Francisco"],
  "marcos juarez": ["Córdoba", "Marcos Juárez"],
  "bell ville": ["Córdoba", "Bell Ville"],
  "villa carlos paz": ["Córdoba", "Villa Carlos Paz"],
  "carlos paz": ["Córdoba", "Villa Carlos Paz"],
  "jesus maria": ["Córdoba", "Jesús María"],
  "pilar cordoba": ["Córdoba", "Pilar"],
  parana: ["Entre Ríos", "Paraná"],
  "concepcion del uruguay": ["Entre Ríos", "Concepción del Uruguay"],
  gualeguaychu: ["Entre Ríos", "Gualeguaychú"],
  concordia: ["Entre Ríos", "Concordia"],
  "san rafael": ["Mendoza", "San Rafael"],
  "lujan de cuyo": ["Mendoza", "Luján de Cuyo"],
  "san miguel de tucuman": ["Tucumán", "San Miguel de Tucumán"],
  resistencia: ["Chaco", "Resistencia"],
  posadas: ["Misiones", "Posadas"],
  "comodoro rivadavia": ["Chubut", "Comodoro Rivadavia"],
  "puerto madryn": ["Chubut", "Puerto Madryn"],
  "santa rosa": ["La Pampa", "Santa Rosa"],
  montevideo: ["Uruguay", "Montevideo"],
  "sao paulo": ["Brasil", "São Paulo"],
  asuncion: ["Paraguay", "Asunción"],
  "santiago de chile": ["Chile", "Santiago"],
};

/** Alias de provincias (normalizados). */
const ALIAS_PROVINCIA: Record<string, string> = {
  caba: "Ciudad Autónoma de Buenos Aires",
  capital: "Ciudad Autónoma de Buenos Aires",
  "capital federal": "Ciudad Autónoma de Buenos Aires",
  "ciudad de buenos aires": "Ciudad Autónoma de Buenos Aires",
  "bs as": "Buenos Aires",
  bsas: "Buenos Aires",
  "provincia de buenos aires": "Buenos Aires",
  "sta fe": "Santa Fe",
  stafe: "Santa Fe",
  tucuman: "Tucumán",
  "tierra del fuego": "Tierra del Fuego",
};

const DICCIONARIO_LUGARES: { clave: string; lugar: Lugar }[] = (() => {
  const out: { clave: string; lugar: Lugar }[] = [];
  for (const p of PROVINCIAS_VALIDAS) out.push({ clave: normalizarTexto(p), lugar: { provincia: p, localidad: null } });
  for (const [k, p] of Object.entries(ALIAS_PROVINCIA)) out.push({ clave: k, lugar: { provincia: p, localidad: null } });
  for (const [k, [p, l]] of Object.entries(LOCALIDADES)) out.push({ clave: k, lugar: { provincia: p, localidad: l } });
  // Las claves más largas primero ("rio segundo" antes que "segundo", "santa fe" antes que "fe").
  return out.sort((a, b) => b.clave.length - a.clave.length);
})();

/** Provincia válida (valor exacto de PROVINCIAS) a partir de un texto, o null. */
export function provinciaDe(s: string | null | undefined): string | null {
  const n = normalizarTexto(s);
  if (!n) return null;
  const exacta = DICCIONARIO_LUGARES.find((x) => x.clave === n);
  if (exacta) return exacta.lugar.provincia;
  return null;
}

/** Lugar (provincia + localidad) a partir de un texto suelto ("Río Segundo", "Rosario, Santa Fe"). */
export function lugarDe(s: string | null | undefined): Lugar | null {
  const n = normalizarTexto(s);
  if (!n) return null;
  const hallados = DICCIONARIO_LUGARES.filter((x) => contiene(n, x.clave));
  if (!hallados.length) return null;
  const conLocalidad = hallados.find((h) => h.lugar.localidad);
  return conLocalidad?.lugar ?? hallados[0].lugar;
}

type LugarHallado = Lugar & { pos: number; previa: string };

/** Lugares mencionados en orden, con la palabra previa ("a", "desde", "para"…). */
function lugaresMencionados(texto: string): LugarHallado[] {
  let n = ` ${normalizarTexto(texto)} `;
  const hallados: LugarHallado[] = [];
  for (const { clave, lugar } of DICCIONARIO_LUGARES) {
    let idx = n.indexOf(` ${clave} `);
    while (idx !== -1) {
      const antes = n.slice(0, idx).trim().split(" ");
      hallados.push({ ...lugar, pos: idx, previa: antes.slice(-2).join(" ") });
      // Tapa lo encontrado para que una clave más corta no lo vuelva a contar.
      n = n.slice(0, idx + 1) + "#".repeat(clave.length) + n.slice(idx + 1 + clave.length);
      idx = n.indexOf(` ${clave} `);
    }
  }
  hallados.sort((a, b) => a.pos - b.pos);
  // "Río Segundo, Córdoba": la provincia pegada a una localidad de esa provincia se funde.
  const out: LugarHallado[] = [];
  for (const h of hallados) {
    const prev = out[out.length - 1];
    if (prev && prev.provincia === h.provincia && (!h.localidad || !prev.localidad) && h.pos - prev.pos < 40) {
      prev.localidad ??= h.localidad;
      continue;
    }
    out.push(h);
  }
  return out;
}

const PREV_ORIGEN = /(^|\s)(desde|de|sale de|saliendo de|carga en|cargando en)$/;
const PREV_DESTINO = /(^|\s)(a|al|para|hasta|hacia|destino|en)$/;

/** Origen y destino mencionados. El origen solo si se dice "desde X" o "de X a Y". */
export function extraerLugares(texto: string): { origen: Lugar | null; destino: Lugar | null; destinoTexto: string | null } {
  const ls = lugaresMencionados(texto);
  let origen: Lugar | null = null;
  let destino: Lugar | null = null;
  const desde = ls.find((l) => /(^|\s)(desde|sale de|saliendo de|carga en|cargando en)$/.test(l.previa));
  if (desde) origen = desde;
  const resto = ls.filter((l) => l !== desde);
  if (!origen && resto.length >= 2 && PREV_ORIGEN.test(resto[0].previa)) {
    origen = resto.shift()!;
  }
  destino = resto.find((l) => PREV_DESTINO.test(l.previa)) ?? resto[0] ?? null;
  const limpio = (l: Lugar | null) => (l ? { provincia: l.provincia, localidad: l.localidad } : null);

  // Destino que no está en el diccionario: "a Villa Constitución" → texto suelto para completar.
  let destinoTexto: string | null = null;
  if (!destino) {
    const m = texto.match(
      /\b(?:a|hasta|hacia|para)\s+((?:[A-ZÁÉÍÓÚÑ][\wáéíóúñü]+)(?:\s+(?:de(?:l)?\s+|la\s+)?[A-ZÁÉÍÓÚÑ][\wáéíóúñü]+)*)/
    );
    if (m && !/^(el|la|los|las|un|una)$/i.test(m[1]) && !/^cuit/i.test(m[1])) destinoTexto = m[1];
  }
  return { origen: limpio(origen), destino: limpio(destino), destinoTexto };
}

// ─── Matching ────────────────────────────────────────────────────────────────

const STOP_CLIENTE = new Set([
  "sa", "s a", "srl", "s r l", "sas", "sociedad", "anonima", "de", "del", "la", "las", "los", "el", "y",
  "transporte", "transportes", "logistica", "servicios", "comercial", "argentina", "group", "grupo",
  "cia", "compania", "hnos", "hermanos", "agro", "industrial", "sh", "e", "hijos",
  // palabras del rubro que aparecen en cualquier pedido
  "flete", "fletes", "viaje", "viajes", "carga", "cargas", "camion", "camiones", "contenedor", "contenedores",
  "cada", "precio", "chofer", "tractor", "semi", "manana", "cuit",
]);

function limpiarRazonSocial(s: string | null | undefined): string {
  return normalizarTexto(s)
    .replace(/\b(s ?a ?s|s ?r ?l|s ?a|s ?h|sociedad anonima|sociedad de responsabilidad limitada)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type Match<T> = { item: T | null; ambiguo: T[] };

/**
 * Cliente por CUIT (exacto) o por nombre/empresa (frase completa dentro del texto, o palabras
 * significativas). `texto` puede ser el mensaje entero o solo el nombre que dijo la IA.
 */
export function matchCliente(clientes: ClienteCat[], q: { texto?: string | null; cuit?: string | null }): Match<ClienteCat> {
  const cuit = soloDigitos(q.cuit);
  if (cuit.length === 11) {
    const porCuit = clientes.filter((c) => soloDigitos(c.cuit) === cuit);
    if (porCuit.length === 1) return { item: porCuit[0], ambiguo: [] };
    if (porCuit.length > 1) return { item: null, ambiguo: porCuit };
  }
  const n = normalizarTexto(q.texto);
  if (!n) return { item: null, ambiguo: [] };
  const puntajes = clientes.map((c) => {
    let p = 0;
    for (const nombre of [c.empresa, c.nombre]) {
      const limpio = limpiarRazonSocial(nombre);
      if (limpio.length >= 4 && contiene(n, limpio)) p = Math.max(p, 100 + limpio.length);
      else if (limpio && contiene(limpio, n) && n.length >= 4) p = Math.max(p, 50 + n.length); // dijo parte del nombre
      else {
        const palabras = limpio.split(" ").filter((w) => w.length >= 4 && !STOP_CLIENTE.has(w));
        const hits = palabras.filter((w) => contiene(n, w)).length;
        if (hits) p = Math.max(p, hits * 10 + (hits === palabras.length ? 5 : 0));
      }
    }
    return { c, p };
  });
  return mejorUnico(puntajes);
}

function mejorUnico<T>(puntajes: { c: T; p: number }[]): Match<T> {
  const conPuntos = puntajes.filter((x) => x.p > 0).sort((a, b) => b.p - a.p);
  if (!conPuntos.length) return { item: null, ambiguo: [] };
  const top = conPuntos.filter((x) => x.p === conPuntos[0].p);
  if (top.length === 1) return { item: top[0].c, ambiguo: [] };
  return { item: null, ambiguo: top.map((x) => x.c) };
}

/** Chofer por apellido (y nombre para desempatar). Prioriza activos. */
export function matchEmpleado(empleados: EmpleadoCat[], texto: string | null | undefined): Match<EmpleadoCat> {
  const n = normalizarTexto(texto);
  if (!n) return { item: null, ambiguo: [] };
  const puntajes = empleados.map((e) => {
    const ap = normalizarTexto(e.apellido);
    const nom = normalizarTexto(e.nombre);
    let p = 0;
    // Algunos tienen "Apellido Nombre" todo en `nombre`.
    const apellidos = ap ? [ap, ...ap.split(" ")] : [];
    if (apellidos.some((a) => a.length >= 3 && contiene(n, a))) p += 20;
    const nombres = nom.split(" ").filter((w) => w.length >= 3);
    if (!ap && nombres.some((w) => w.length >= 4 && contiene(n, w))) p += 10; // "Apellido Nombre" todo junto
    else if (nombres.some((w) => contiene(n, w))) p += p ? 5 : 3;
    if (p && e.activo) p += 1;
    return { c: e, p };
  });
  // Solo el nombre de pila (sin apellido) no alcanza si hay más de uno.
  const r = mejorUnico(puntajes);
  if (r.item) {
    const p = puntajes.find((x) => x.c === r.item)!.p;
    if (p < 5) return { item: null, ambiguo: [] };
  }
  return r;
}

/** Vehículo por patente (normalizada; acepta solo los números si son únicos: "el 123"). */
export function matchVehiculo(vehiculos: VehiculoCat[], q: { texto?: string | null; patente?: string | null }): Match<VehiculoCat> {
  const candidatas = new Set<string>();
  if (q.patente) candidatas.add(normalizarPatente(q.patente));
  for (const p of extraerPatentes(q.texto ?? "")) candidatas.add(p);
  for (const p of candidatas) {
    const v = vehiculos.filter((x) => normalizarPatente(x.patente) === p);
    if (v.length === 1) return { item: v[0], ambiguo: [] };
  }
  return { item: null, ambiguo: [] };
}

// ─── Parser heurístico completo ──────────────────────────────────────────────

const nombreCliente = (c: ClienteCat) => c.empresa?.trim() || c.nombre;
export const nombreEmpleado = (e: Pick<EmpleadoCat, "nombre" | "apellido">) =>
  e.apellido ? `${e.apellido}, ${e.nombre}` : e.nombre;

/** Texto normalizado sin lugares ni el nombre del chofer (para buscar el cliente sin falsos positivos). */
function textoSinLugaresNiChofer(texto: string, chofer: EmpleadoCat | null): string {
  let n = ` ${normalizarTexto(texto)} `;
  const quitar = DICCIONARIO_LUGARES.map((x) => x.clave);
  if (chofer) quitar.unshift(...normalizarTexto(`${chofer.apellido ?? ""} ${chofer.nombre}`).split(" ").filter((w) => w.length >= 3));
  for (const q of quitar) n = n.split(` ${q} `).join(" ");
  return n.trim();
}

/**
 * Interpreta un mensaje sin IA: cantidad, cliente (CUIT/nombre), lugares, fecha, monto, IVA,
 * chofer, vehículo, carga y contenedor. Devuelve un solo borrador (con `cantidad`).
 */
export function interpretarHeuristico(texto: string, cat: Catalogo, hoy: string): Borrador {
  const b = borradorVacio();
  b.cantidad = extraerCantidad(texto);

  // Chofer primero: su apellido no tiene que confundirse con un cliente.
  const me = matchEmpleado(cat.empleados, texto);
  if (me.item) b.empleadoId = me.item.id;
  else if (me.ambiguo.length) b.avisos.push(`Chofer ambiguo: ${me.ambiguo.slice(0, 3).map(nombreEmpleado).join(" / ")}`);

  const cuits = extraerCuits(texto);
  b.cuit = cuits[0] ?? null;
  const mc = matchCliente(cat.clientes, { texto: textoSinLugaresNiChofer(texto, me.item), cuit: b.cuit });
  if (mc.item) {
    b.clienteId = mc.item.id;
    b.cliente = nombreCliente(mc.item);
  } else if (mc.ambiguo.length) {
    b.avisos.push(`Cliente ambiguo: ${mc.ambiguo.slice(0, 3).map(nombreCliente).join(" / ")}`);
  } else if (b.cuit) {
    b.avisos.push(`El CUIT ${formatearCuit(b.cuit)} no está en clientes`);
  }

  const { origen, destino, destinoTexto } = extraerLugares(texto);
  if (origen) {
    b.origen = origen.provincia;
    b.origenLocalidad = origen.localidad;
  }
  if (destino) {
    b.destino = destino.provincia;
    b.destinoLocalidad = destino.localidad;
  } else if (destinoTexto && !(b.cliente && contiene(normalizarTexto(b.cliente), normalizarTexto(destinoTexto)))) {
    b.destinoLocalidad = destinoTexto;
    b.avisos.push(`No sé de qué provincia es "${destinoTexto}"`);
  }

  b.fecha = extraerFecha(texto, hoy);
  const monto = extraerMonto(texto);
  if (monto !== null) {
    b.precio = monto;
    b.precioFuente = "texto";
    if (b.cantidad > 1 && /\ben total\b|\btotal\b/.test(normalizarTexto(texto)) && !/\bcada\b|\bc u\b/.test(normalizarTexto(texto))) {
      b.precio = Math.round((monto / b.cantidad) * 100) / 100;
      b.avisos.push(`Precio total dividido en ${b.cantidad} viajes`);
    }
  }
  const iva = extraerIva(texto);
  if (iva !== null) b.precioConIva = iva;

  const mv = matchVehiculo(cat.vehiculos, { texto });
  if (mv.item) b.vehiculoId = mv.item.id;

  b.contenedorNum = extraerContenedorNum(texto);
  b.tipoContenedor = extraerTipoContenedor(texto);
  b.tipoCarga = extraerTipoCarga(texto, !!(b.contenedorNum || b.tipoContenedor));
  return b;
}

/**
 * Defaults que no necesitan la base: origen Santa Fe/Rosario, vehículo habitual del chofer,
 * cantidad acotada y tipo de carga válido.
 */
export function aplicarDefaults(b: Borrador, cat: Catalogo): Borrador {
  const r = { ...b, avisos: [...b.avisos] };
  if (!r.origen) {
    r.origen = ORIGEN_DEFAULT.provincia;
    r.origenLocalidad ??= ORIGEN_DEFAULT.localidad;
  }
  if (r.empleadoId && !r.vehiculoId) {
    const e = cat.empleados.find((x) => x.id === r.empleadoId);
    if (e?.vehiculoId && cat.vehiculos.some((v) => v.id === e.vehiculoId)) r.vehiculoId = e.vehiculoId;
  }
  r.cantidad = Math.min(Math.max(1, Math.round(r.cantidad || 1)), MAX_CANTIDAD);
  if (!TIPOS_CARGA.includes(r.tipoCarga)) r.tipoCarga = "Carga General";
  return r;
}

// ─── Resultado de la IA ──────────────────────────────────────────────────────

const strIA = (v: unknown, max = 200): string | null => {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v).trim();
  return s && s.toLowerCase() !== "null" ? s.slice(0, max) : null;
};
const numIA = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const limpio = v.replace(/[^\d.,]/g, "");
    const n = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(limpio)
      ? parseFloat(limpio.replace(/\./g, "").replace(",", "."))
      : parseFloat(limpio.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

/**
 * Convierte la respuesta JSON de la IA en borradores, validando cada id contra el catálogo y
 * corrigiendo con el matching determinístico (CUIT, patente, apellido). El `base` (heurístico
 * sobre el texto entero) completa lo que la IA dejó vacío y manda en CUIT/patente explícitos.
 */
export function borradoresDesdeIA(j: Record<string, unknown>, cat: Catalogo, base: Borrador, hoy: string): Borrador[] {
  const lista = Array.isArray(j.viajes) ? j.viajes : [];
  const out: Borrador[] = [];
  for (const raw of lista.slice(0, 10)) {
    if (!raw || typeof raw !== "object") continue;
    const v = raw as Record<string, unknown>;
    const b = borradorVacio();
    b.avisos = [];
    const cant = numIA(v.cantidad);
    b.cantidad = cant && cant >= 1 ? Math.min(Math.round(cant), MAX_CANTIDAD) : 1;

    // Cliente: CUIT explícito del texto > id de la IA validado > nombre que dijo la IA.
    b.cuit = soloDigitos(strIA(v.cuit)).length === 11 ? soloDigitos(strIA(v.cuit)) : base.cuit;
    const porId = cat.clientes.find((c) => c.id === strIA(v.clienteId));
    const porCuit = b.cuit ? matchCliente(cat.clientes, { cuit: b.cuit }).item : null;
    const porNombre = matchCliente(cat.clientes, { texto: strIA(v.cliente) }).item;
    const cli = porCuit ?? porId ?? porNombre ?? null;
    if (cli) {
      b.clienteId = cli.id;
      b.cliente = nombreCliente(cli);
    } else {
      b.cliente = strIA(v.cliente, 120);
      if (b.cliente) b.avisos.push(`"${b.cliente}" no está en clientes`);
      else if (b.cuit) b.avisos.push(`El CUIT ${formatearCuit(b.cuit)} no está en clientes`);
    }

    const lugar = (prov: unknown, loc: unknown): Lugar | null => {
      const p = provinciaDe(strIA(prov)) ?? lugarDe(strIA(loc))?.provincia ?? null;
      const l = strIA(loc, 80);
      if (!p && !l) return null;
      return { provincia: p ?? "", localidad: l && normalizarTexto(l) !== normalizarTexto(p) ? l : null };
    };
    const o = lugar(v.origenProvincia, v.origenLocalidad);
    if (o) {
      b.origen = o.provincia || null;
      b.origenLocalidad = o.localidad;
    }
    const d = lugar(v.destinoProvincia, v.destinoLocalidad);
    if (d) {
      b.destino = d.provincia || null;
      b.destinoLocalidad = d.localidad;
      if (!b.destino && d.localidad) b.avisos.push(`No sé de qué provincia es "${d.localidad}"`);
    }

    const f = strIA(v.fecha, 10);
    b.fecha = f && fechaISOValida(f) && f >= sumarDias(hoy, -400) ? f : null;
    const precio = numIA(v.precio);
    if (precio !== null && precio >= 1000 && precio < 1e10) {
      b.precio = Math.round(precio * 100) / 100;
      b.precioFuente = "texto";
    }
    b.precioConIva = v.precioConIva === true || v.precioConIva === "true";

    // Chofer: id validado o apellido.
    const emp =
      cat.empleados.find((e) => e.id === strIA(v.empleadoId)) ?? matchEmpleado(cat.empleados, strIA(v.chofer)).item;
    if (emp) b.empleadoId = emp.id;
    else if (strIA(v.chofer)) b.avisos.push(`No encontré al chofer "${strIA(v.chofer)}"`);

    // Vehículo: patente explícita > id validado.
    const porPatente = matchVehiculo(cat.vehiculos, { patente: strIA(v.patente) }).item;
    const veh = porPatente ?? cat.vehiculos.find((x) => x.id === strIA(v.vehiculoId)) ?? null;
    if (veh) b.vehiculoId = veh.id;

    const tc = strIA(v.tipoCarga);
    b.tipoCarga = TIPOS_CARGA.find((t) => normalizarTexto(t) === normalizarTexto(tc)) ?? "Carga General";
    const cont = normalizarContenedor(strIA(v.tipoContenedor, 10));
    b.tipoContenedor = cont || null;
    const num = strIA(v.contenedorNum, 20)?.toUpperCase().replace(/[^A-Z0-9]/g, "") ?? "";
    b.contenedorNum = /^[A-Z]{4}\d{7}$/.test(num) ? num : null;
    b.notas = strIA(v.notas, 500);
    out.push(b);
  }
  if (out.length === 1) completarCon(out[0], base);
  else {
    // Varios borradores: lo inequívoco del texto (CUIT, patente) vale para todos si la IA no lo puso.
    for (const b of out) {
      if (!b.clienteId && base.clienteId && base.cuit) {
        b.clienteId = base.clienteId;
        b.cliente = base.cliente;
      }
    }
  }
  return out;
}

/** Completa un borrador de la IA con lo que encontró el heurístico; CUIT y patente del texto mandan. */
function completarCon(b: Borrador, base: Borrador) {
  if (base.cuit && base.clienteId) {
    b.clienteId = base.clienteId;
    b.cliente = base.cliente;
    b.avisos = b.avisos.filter((a) => !a.includes("no está en clientes"));
  }
  if (!b.clienteId && !b.cliente) {
    b.clienteId = base.clienteId;
    b.cliente = base.cliente;
  }
  b.cuit ??= base.cuit;
  if (!b.origen && base.origen) {
    b.origen = base.origen;
    b.origenLocalidad ??= base.origenLocalidad;
  }
  if (!b.destino && base.destino) {
    b.destino = base.destino;
    b.destinoLocalidad ??= base.destinoLocalidad;
  }
  b.fecha ??= base.fecha;
  if (b.precio == null && base.precio != null) {
    b.precio = base.precio;
    b.precioFuente = base.precioFuente;
  }
  if (b.cantidad === 1 && base.cantidad > 1) b.cantidad = base.cantidad;
  b.empleadoId ??= base.empleadoId;
  const basePatente = base.vehiculoId;
  if (basePatente) b.vehiculoId = basePatente; // patente dicha en el texto
  b.contenedorNum ??= base.contenedorNum;
  b.tipoContenedor ??= base.tipoContenedor;
  if (b.tipoCarga === "Carga General" && base.tipoCarga !== "Carga General") b.tipoCarga = base.tipoCarga;
}

/** Notas que se guardan en el viaje: localidades (el form solo guarda provincia) y el mensaje original. */
export function notasViaje(b: Pick<Borrador, "origenLocalidad" | "destinoLocalidad" | "notas">, texto?: string | null): string | null {
  const partes = [
    b.origenLocalidad && `Origen: ${b.origenLocalidad}`,
    b.destinoLocalidad && `Destino: ${b.destinoLocalidad}`,
    b.notas,
    texto?.trim() && `Pedido: «${texto.trim().slice(0, 600)}»`,
  ].filter(Boolean);
  return partes.length ? partes.join("\n") : null;
}
