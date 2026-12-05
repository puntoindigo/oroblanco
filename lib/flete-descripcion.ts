// Descripción de una factura/pedido de flete → origen y destino (regla confirmada por el dueño):
//   "Flete a X"     = Rosario (Santa Fe) → X
//   "Flete desde X" = X → Rosario (Santa Fe)
//   "Flete local"   = Rosario → Rosario
// Facturas iguales (mismo cliente, misma descripción e importe) NO son duplicadas: son viajes distintos.
// Puro (sin Prisma ni red). Test: npx tsx scripts/test-flete-descripcion.mts

export type FleteDescripcion = {
  tipo: "a" | "desde" | "local";
  origen: string;
  destino: string;
  provinciaOrigen: string | null;
  provinciaDestino: string | null;
};

/** Base de la empresa: todos los fletes salen de (o vuelven a) Rosario. */
export const BASE = { lugar: "Rosario", provincia: "Santa Fe" } as const;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const PROVINCIAS = [
  "Buenos Aires", "Ciudad Autónoma de Buenos Aires", "Catamarca", "Chaco", "Chubut", "Córdoba", "Corrientes",
  "Entre Ríos", "Formosa", "Jujuy", "La Pampa", "La Rioja", "Mendoza", "Misiones", "Neuquén", "Río Negro", "Salta",
  "San Juan", "San Luis", "Santa Cruz", "Santa Fe", "Santiago del Estero", "Tierra del Fuego", "Tucumán",
];

/** Abreviaturas de provincia que se escriben en WhatsApp / facturas. */
const ALIAS_PROVINCIA: Record<string, string> = {
  caba: "Ciudad Autónoma de Buenos Aires",
  "capital federal": "Ciudad Autónoma de Buenos Aires",
  "bs as": "Buenos Aires",
  bsas: "Buenos Aires",
  pba: "Buenos Aires",
  "pcia de buenos aires": "Buenos Aires",
  "provincia de buenos aires": "Buenos Aires",
  cba: "Córdoba",
  "sta fe": "Santa Fe",
  "pcia de santa fe": "Santa Fe",
  "e rios": "Entre Ríos",
  "entre rios": "Entre Ríos",
  tucuman: "Tucumán",
};

/** Localidades frecuentes (nombre como se muestra, provincia). Clave = nombre normalizado. */
const LOCALIDADES: [string, string][] = [
  // Santa Fe
  ["Rosario", "Santa Fe"], ["TPR", "Santa Fe"], ["San Lorenzo", "Santa Fe"], ["Puerto San Martín", "Santa Fe"],
  ["Villa Constitución", "Santa Fe"], ["Villa Gobernador Gálvez", "Santa Fe"], ["Timbúes", "Santa Fe"],
  ["Arroyo Seco", "Santa Fe"], ["Funes", "Santa Fe"], ["Roldán", "Santa Fe"], ["Pérez", "Santa Fe"],
  ["Granadero Baigorria", "Santa Fe"], ["Capitán Bermúdez", "Santa Fe"], ["Fray Luis Beltrán", "Santa Fe"],
  ["Rafaela", "Santa Fe"], ["Venado Tuerto", "Santa Fe"], ["Reconquista", "Santa Fe"], ["Cañada de Gómez", "Santa Fe"],
  ["Casilda", "Santa Fe"], ["Firmat", "Santa Fe"], ["Rufino", "Santa Fe"], ["Esperanza", "Santa Fe"],
  ["Totoras", "Santa Fe"], ["Las Rosas", "Santa Fe"], ["Armstrong", "Santa Fe"],
  // Córdoba
  ["Córdoba Capital", "Córdoba"], ["Río Segundo", "Córdoba"], ["Río Tercero", "Córdoba"], ["Río Cuarto", "Córdoba"],
  ["Villa María", "Córdoba"], ["San Francisco", "Córdoba"], ["Marcos Juárez", "Córdoba"], ["Bell Ville", "Córdoba"],
  ["Leones", "Córdoba"], ["Oncativo", "Córdoba"], ["Oliva", "Córdoba"], ["Jesús María", "Córdoba"],
  ["Villa Carlos Paz", "Córdoba"], ["Alta Gracia", "Córdoba"], ["Laboulaye", "Córdoba"], ["Corral de Bustos", "Córdoba"],
  ["Arroyito", "Córdoba"], ["Malagueño", "Córdoba"],
  // Buenos Aires
  ["Lincoln", "Buenos Aires"], ["Pergamino", "Buenos Aires"], ["San Nicolás", "Buenos Aires"], ["Ramallo", "Buenos Aires"],
  ["San Pedro", "Buenos Aires"], ["Zárate", "Buenos Aires"], ["Campana", "Buenos Aires"], ["Junín", "Buenos Aires"],
  ["Chivilcoy", "Buenos Aires"], ["Bahía Blanca", "Buenos Aires"], ["Mar del Plata", "Buenos Aires"],
  ["La Plata", "Buenos Aires"], ["Dock Sud", "Buenos Aires"], ["Exolgan", "Buenos Aires"], ["Olavarría", "Buenos Aires"],
  ["Tandil", "Buenos Aires"], ["Necochea", "Buenos Aires"], ["Arrecifes", "Buenos Aires"], ["Rojas", "Buenos Aires"], ["Trenque Lauquen", "Buenos Aires"], ["Escobar", "Buenos Aires"],
  ["Baradero", "Buenos Aires"], ["Luján", "Buenos Aires"],
  // CABA
  ["Puerto Madero", "Ciudad Autónoma de Buenos Aires"], ["Puerto Nuevo", "Ciudad Autónoma de Buenos Aires"],
  ["Puerto de Buenos Aires", "Ciudad Autónoma de Buenos Aires"],
  // Entre Ríos y resto
  ["Paraná", "Entre Ríos"], ["Gualeguaychú", "Entre Ríos"], ["Concepción del Uruguay", "Entre Ríos"],
  ["Concordia", "Entre Ríos"], ["Mendoza Capital", "Mendoza"], ["San Rafael", "Mendoza"],
  ["San Miguel de Tucumán", "Tucumán"], ["Resistencia", "Chaco"], ["Posadas", "Misiones"], ["Santa Rosa", "La Pampa"],
  ["General Pico", "La Pampa"], ["Neuquén Capital", "Neuquén"], ["Comodoro Rivadavia", "Chubut"],
  ["Puerto Madryn", "Chubut"], ["Ushuaia", "Tierra del Fuego"], ["Salta Capital", "Salta"],
];

// Sin localidades ambiguas (Pilar, Colón, San Justo, Mercedes, Victoria existen en más de una provincia).
const POR_LOCALIDAD = new Map(LOCALIDADES.map(([nombre, prov]) => [norm(nombre), { nombre, prov }]));
const POR_PROVINCIA = new Map([
  ...PROVINCIAS.map((p) => [norm(p), p] as const),
  ...Object.entries(ALIAS_PROVINCIA).map(([k, p]) => [norm(k), p] as const),
]);

/**
 * Lugar escrito a mano → { lugar, provincia }. Reconoce "Lincoln", "Río Segundo/Córdoba", "Lincoln, Bs As",
 * "Córdoba" (provincia), "Rosario (TPR)". Si no reconoce la localidad deja el texto tal cual y provincia null
 * (salvo que traiga la provincia al lado: "Pueblo X, Córdoba").
 */
export function localidadConProvincia(texto: string): { lugar: string; provincia: string | null } {
  const lugar = texto.replace(/\s+/g, " ").trim().replace(/[.,;:\-–]+$/, "").trim();
  if (!lugar) return { lugar: "", provincia: null };
  const partes = lugar.split(/\s*[/,]\s*|\s+-\s+/).filter(Boolean);
  const principal = partes[0] ?? lugar;
  // "Localidad/Provincia" o "Localidad, Provincia": manda la provincia escrita.
  const provEscrita = partes.slice(1).map((p) => POR_PROVINCIA.get(norm(p))).find(Boolean) ?? null;
  const n = norm(principal.replace(/\(.*?\)/g, " "));
  const loc = POR_LOCALIDAD.get(n);
  if (loc) return { lugar: loc.nombre, provincia: provEscrita ?? loc.prov };
  const prov = POR_PROVINCIA.get(n);
  if (prov) return { lugar: prov === "Ciudad Autónoma de Buenos Aires" ? "CABA" : prov, provincia: prov };
  // "Rosario (TPR)", "Puerto Rosario": alguna localidad conocida como palabra completa.
  for (const [k, v] of POR_LOCALIDAD) {
    if (k.length >= 4 && new RegExp(`(^| )${k}( |$)`).test(n)) return { lugar: principal.trim(), provincia: provEscrita ?? v.prov };
  }
  return { lugar: principal.trim(), provincia: provEscrita };
}

// "flete(s)" seguido de a/hasta/para | desde | local. Lo que sigue al lugar (importe, "cada viaje", "x 3") se corta.
const RE_FLETE = /\bfletes?\s+(?:(local(?:es)?)\b|(desde)\s+(.+)|(a|al|hasta|para)\s+(.+))/i;
const CORTE = /\s*(?:\$|\d{1,3}(?:\.\d{3})+|\b\d+\s*(?:x|viajes?|fc|fletes?)\b|\bx\s*\d|\bcada\b|\bpor\b|\bde\s+\$|\bcon\b|\bdesde\b|\bpara\b|\bhoy\b|\bmañana\b|\bpasado\b|\bel\s+(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|\d)|\bcontenedor|\bcont\.|[()\n;·|]|\s-\s|\s+y\s+(?:\d|vuelta)|$)/i;

/**
 * Parsea "Flete a Córdoba", "3 Fc de Flete a Córdoba 1.400.000 cada viaje", "FLETE DESDE LINCOLN",
 * "Flete local". Devuelve null si el texto no describe un flete con esa forma.
 */
export function parsearFlete(texto: string | null | undefined): FleteDescripcion | null {
  const t = (texto ?? "").replace(/\s+/g, " ").trim();
  const m = RE_FLETE.exec(t);
  if (!m) return null;
  if (m[1]) {
    return { tipo: "local", origen: BASE.lugar, destino: BASE.lugar, provinciaOrigen: BASE.provincia, provinciaDestino: BASE.provincia };
  }
  const resto = (m[3] ?? m[5] ?? "").trim();
  const corte = CORTE.exec(resto);
  const crudo = (corte ? resto.slice(0, corte.index) : resto).trim();
  const { lugar, provincia } = localidadConProvincia(crudo);
  if (!lugar) return null;
  if (m[2]) {
    return { tipo: "desde", origen: lugar, destino: BASE.lugar, provinciaOrigen: provincia, provinciaDestino: BASE.provincia };
  }
  return { tipo: "a", origen: BASE.lugar, destino: lugar, provinciaOrigen: BASE.provincia, provinciaDestino: provincia };
}

/** "Rosario (Santa Fe) → Córdoba" para mostrar la sugerencia. */
export function textoRuta(f: Pick<FleteDescripcion, "origen" | "destino" | "provinciaOrigen" | "provinciaDestino">): string {
  const lado = (lugar: string, prov: string | null) => (prov && norm(prov) !== norm(lugar) && lugar !== "CABA" ? `${lugar} (${prov})` : lugar);
  return `${lado(f.origen, f.provinciaOrigen)} → ${lado(f.destino, f.provinciaDestino)}`;
}

/** Lo que usa el alta rápida: provincia + localidad de origen y destino (Borrador de lib/viaje-rapido.ts). */
type LugaresBorrador = {
  origen: string | null;
  origenLocalidad: string | null;
  destino: string | null;
  destinoLocalidad: string | null;
  avisos: string[];
};

/**
 * Alta rápida: si el texto dice "flete a X" / "flete desde X" / "flete local", aplica la regla del dueño.
 * El lado Rosario solo completa lo que falte (si el mensaje dijo otro origen, manda el mensaje); el lado X
 * pisa lo interpretado si la localidad se reconoce, y si no completa la localidad y pide la provincia.
 */
export function aplicarFlete<T extends LugaresBorrador>(b: T, texto: string): T {
  const f = parsearFlete(texto);
  if (!f) return b;
  const r = { ...b, avisos: [...b.avisos] };
  const fijar = (lado: "origen" | "destino", lugar: string, prov: string | null, esBase: boolean) => {
    const loc = (prov && norm(lugar) === norm(prov)) || lugar === "CABA" ? null : lugar;
    if (prov && (!esBase || !r[lado])) {
      r[lado] = prov;
      r[`${lado}Localidad`] = loc;
      // Ya se sabe la provincia: fuera el aviso del lector básico sobre ese lugar.
      r.avisos = r.avisos.filter((a) => !(a.startsWith("No sé de qué provincia es") && norm(a).endsWith(norm(lugar))));
    } else if (!prov && !r[lado]) {
      r[`${lado}Localidad`] = loc;
      const aviso = `No sé de qué provincia es "${lugar}"`;
      if (!r.avisos.includes(aviso)) r.avisos.push(aviso);
    }
  };
  fijar("origen", f.origen, f.provinciaOrigen, f.tipo !== "desde");
  fijar("destino", f.destino, f.provinciaDestino, f.tipo !== "a");
  return r;
}
