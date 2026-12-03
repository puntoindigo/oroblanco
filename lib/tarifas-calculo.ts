// Lógica pura del tarifario y de validación de presupuestos (sin prisma ni red): se testea con
// `npx tsx scripts/test-tarifas.mts`.

/** Minúsculas, sin acentos, sin signos y con espacios colapsados. "Rosario (Sta. Fe)" → "rosario sta fe". */
export function normalizarTexto(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Código de contenedor canónico: "40' HC" → "40HC", "20" → "20DV", "40 std" → "40DV". */
export function normalizarContenedor(s: string | null | undefined): string {
  let c = (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!c) return "";
  c = c.replace(/(ST|STD|GP)$/, "DV");
  if (c === "20" || c === "40" || c === "45") c = `${c}DV`;
  if (c === "40HQ" || c === "HC40" || c === "HQ40") c = "40HC";
  return c;
}

export type TarifaLike = {
  id: string;
  origen: string;
  destino: string;
  tipoContenedor: string | null;
  tipoCarga: string | null;
  precio: number;
  precioConIva: boolean;
  vigenteDesde: Date;
  vigenteHasta: Date | null;
  activo: boolean;
};

export type ConsultaTarifa = {
  origen: string;
  destino: string;
  tipoContenedor?: string | null;
  tipoCarga?: string | null;
  fecha?: Date;
};

/**
 * Qué tan bien coincide un lugar de la tarifa con el pedido: 2 = igual (normalizado),
 * 1 = la tarifa aparece como palabra/s dentro del pedido ("rosario" en "rosario santa fe"),
 * 0 = no coincide.
 */
export function coincidenciaLugar(tarifa: string, pedido: string): 0 | 1 | 2 {
  const t = normalizarTexto(tarifa);
  const p = normalizarTexto(pedido);
  if (!t || !p) return 0;
  if (t === p) return 2;
  if (` ${p} `.includes(` ${t} `)) return 1;
  return 0;
}

function vigente(t: TarifaLike, fecha: Date): boolean {
  if (!t.activo) return false;
  if (t.vigenteDesde.getTime() > fecha.getTime()) return false;
  // vigenteHasta se toma inclusive hasta el final de ese día.
  if (t.vigenteHasta && t.vigenteHasta.getTime() + 86_400_000 <= fecha.getTime()) return false;
  return true;
}

/**
 * Puntaje de una tarifa para la consulta, o null si no aplica. Más alto = más específica.
 * Orden de importancia: contenedor exacto > tipo de carga exacto > origen/destino exactos (vs contenidos).
 * Un campo vacío en la tarifa es comodín; uno cargado que no coincide la descarta.
 */
export function puntajeTarifa(t: TarifaLike, q: ConsultaTarifa): number | null {
  const fecha = q.fecha ?? new Date();
  if (!vigente(t, fecha)) return null;
  const o = coincidenciaLugar(t.origen, q.origen);
  const d = coincidenciaLugar(t.destino, q.destino);
  if (!o || !d) return null;

  let puntos = o + d; // 2..4
  if (t.tipoContenedor) {
    const qc = normalizarContenedor(q.tipoContenedor);
    if (!qc || normalizarContenedor(t.tipoContenedor) !== qc) return null;
    puntos += 20;
  }
  if (t.tipoCarga) {
    const qc = normalizarTexto(q.tipoCarga);
    if (!qc || normalizarTexto(t.tipoCarga) !== qc) return null;
    puntos += 10;
  }
  return puntos;
}

/** Elige la tarifa más específica vigente; a igual puntaje, la de vigenteDesde más reciente. */
export function elegirTarifa<T extends TarifaLike>(tarifas: T[], q: ConsultaTarifa): T | null {
  let mejor: { t: T; p: number } | null = null;
  for (const t of tarifas) {
    const p = puntajeTarifa(t, q);
    if (p === null) continue;
    if (
      !mejor ||
      p > mejor.p ||
      (p === mejor.p && t.vigenteDesde.getTime() > mejor.t.vigenteDesde.getTime())
    ) {
      mejor = { t, p };
    }
  }
  return mejor?.t ?? null;
}

// ─── Validación ──────────────────────────────────────────────────────────────

export class ErrorValidacion extends Error {}

function str(v: unknown, campo: string, { max = 200, requerido = false } = {}): string | null {
  if (v === undefined || v === null || v === "") {
    if (requerido) throw new ErrorValidacion(`Falta ${campo}`);
    return null;
  }
  if (typeof v !== "string" && typeof v !== "number") throw new ErrorValidacion(`${campo} inválido`);
  const s = String(v).trim();
  if (!s) {
    if (requerido) throw new ErrorValidacion(`Falta ${campo}`);
    return null;
  }
  if (s.length > max) throw new ErrorValidacion(`${campo} supera ${max} caracteres`);
  return s;
}

function fechaDia(v: unknown, campo: string, requerido: boolean): Date | null {
  const s = str(v, campo, { max: 30, requerido });
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) throw new ErrorValidacion(`${campo} inválida (usar AAAA-MM-DD)`);
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00-03:00`);
  if (isNaN(d.getTime())) throw new ErrorValidacion(`${campo} inválida`);
  return d;
}

export type TarifaInput = {
  origen: string;
  destino: string;
  tipoContenedor: string | null;
  tipoCarga: string | null;
  precio: number;
  precioConIva: boolean;
  vigenteDesde: Date;
  vigenteHasta: Date | null;
  notas: string | null;
  activo: boolean;
};

/** Valida el body del ABM de tarifas. Lanza ErrorValidacion con un mensaje para el usuario. */
export function validarTarifa(body: unknown): TarifaInput {
  if (!body || typeof body !== "object") throw new ErrorValidacion("Datos inválidos");
  const b = body as Record<string, unknown>;
  const origen = str(b.origen, "Origen", { requerido: true })!;
  const destino = str(b.destino, "Destino", { requerido: true })!;
  const contenedor = str(b.tipoContenedor, "Tipo de contenedor", { max: 20 });
  const tipoCarga = str(b.tipoCarga, "Tipo de carga");
  const precio = typeof b.precio === "number" ? b.precio : parseFloat(String(b.precio ?? ""));
  if (!Number.isFinite(precio) || precio <= 0 || precio > 1e9) throw new ErrorValidacion("Precio inválido");
  const vigenteDesde = fechaDia(b.vigenteDesde, "Vigente desde", true)!;
  const vigenteHasta = fechaDia(b.vigenteHasta, "Vigente hasta", false);
  if (vigenteHasta && vigenteHasta < vigenteDesde) {
    throw new ErrorValidacion("\"Vigente hasta\" no puede ser anterior a \"Vigente desde\"");
  }
  return {
    origen,
    destino,
    tipoContenedor: contenedor ? normalizarContenedor(contenedor) : null,
    tipoCarga,
    precio: Math.round(precio * 100) / 100,
    precioConIva: b.precioConIva === true || b.precioConIva === "true",
    vigenteDesde,
    vigenteHasta,
    notas: str(b.notas, "Notas", { max: 1000 }),
    activo: b.activo === undefined ? true : b.activo === true || b.activo === "true",
  };
}

export type PresupuestoPublicoInput = {
  nombre: string;
  empresa: string | null;
  telefono: string;
  email: string | null;
  origen: string;
  destino: string;
  tipoCarga: string;
  tipoContenedor: string | null;
  peso: number | null;
  fechaEstimada: Date | null;
  mensaje: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
};

const RE_TEL = /^\+?[0-9 ()\-.]{6,25}$/;
const RE_EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

/** Solo los dígitos de un teléfono (para comparar "341 555-0000" con "3415550000"). */
export function digitosTel(s: string | null | undefined): string {
  return (s ?? "").replace(/\D/g, "");
}

/** Valida el formulario público del sitio. Lanza ErrorValidacion. */
export function validarPresupuestoPublico(body: unknown): PresupuestoPublicoInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ErrorValidacion("Datos inválidos");
  const b = body as Record<string, unknown>;
  const nombre = str(b.nombre, "Nombre", { requerido: true })!;
  const telefono = str(b.telefono, "Teléfono", { max: 25, requerido: true })!;
  if (!RE_TEL.test(telefono) || digitosTel(telefono).length < 6 || digitosTel(telefono).length > 15) {
    throw new ErrorValidacion("Teléfono inválido");
  }
  const email = str(b.email, "Email", { max: 200 });
  if (email && !RE_EMAIL.test(email)) throw new ErrorValidacion("Email inválido");

  let peso: number | null = null;
  if (b.peso !== undefined && b.peso !== null && b.peso !== "") {
    peso = typeof b.peso === "number" ? b.peso : parseFloat(String(b.peso).replace(",", "."));
    if (!Number.isFinite(peso) || peso < 0 || peso > 100_000) throw new ErrorValidacion("Peso inválido");
  }

  let fechaEstimada: Date | null = null;
  const f = str(b.fechaEstimada, "Fecha estimada", { max: 30 });
  if (f) {
    const d = new Date(f);
    if (isNaN(d.getTime())) throw new ErrorValidacion("Fecha estimada inválida");
    const anio = d.getUTCFullYear();
    if (anio < 2000 || anio > 2100) throw new ErrorValidacion("Fecha estimada inválida");
    fechaEstimada = d;
  }

  const contenedor = str(b.tipoContenedor, "Tipo de contenedor", { max: 20 });

  return {
    nombre,
    empresa: str(b.empresa, "Empresa"),
    telefono,
    email,
    origen: str(b.origen, "Origen", { requerido: true })!,
    destino: str(b.destino, "Destino", { requerido: true })!,
    tipoCarga: str(b.tipoCarga, "Tipo de carga", { requerido: true })!,
    tipoContenedor: contenedor ? normalizarContenedor(contenedor) : null,
    peso,
    fechaEstimada,
    mensaje: str(b.mensaje, "Mensaje", { max: 2000 }),
    utmSource: str(b.utmSource, "utm_source", { max: 100 }),
    utmCampaign: str(b.utmCampaign, "utm_campaign", { max: 100 }),
  };
}

/** Máximo de presupuestos por teléfono o IP por hora desde el formulario público. */
export const MAX_PRESUPUESTOS_POR_HORA = 5;

// ─── Métricas ────────────────────────────────────────────────────────────────

export type PresupuestoMetrica = {
  estado: string;
  createdAt: Date;
  respondidoAt: Date | null;
};

/**
 * Métricas de la bandeja sobre los presupuestos de un período.
 * - convertidos: los que pasaron a un estado operativo (ni PRESUPUESTO ni CANCELADO).
 * - tasa: convertidos / cerrados (convertidos + descartados); null si no hay cerrados.
 * - horasRespuesta: promedio de respondidoAt − createdAt de los respondidos; null si no hay.
 */
export function metricasPresupuestos(items: PresupuestoMetrica[]) {
  let convertidos = 0;
  let descartados = 0;
  let abiertos = 0;
  let sumaMs = 0;
  let respondidos = 0;
  for (const p of items) {
    if (p.estado === "PRESUPUESTO") abiertos++;
    else if (p.estado === "CANCELADO") descartados++;
    else convertidos++;
    if (p.respondidoAt) {
      sumaMs += Math.max(0, p.respondidoAt.getTime() - p.createdAt.getTime());
      respondidos++;
    }
  }
  const cerrados = convertidos + descartados;
  return {
    total: items.length,
    abiertos,
    convertidos,
    descartados,
    tasa: cerrados ? convertidos / cerrados : null,
    horasRespuesta: respondidos ? sumaMs / respondidos / 3_600_000 : null,
  };
}
