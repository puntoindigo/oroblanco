import { prisma } from "./prisma";
import { extraerJSON, normalizarPatente, num, str, visionIA } from "./eir";
import { estadoVencimiento } from "./vencimientos";
import { mismaCompania } from "./companias";

/**
 * Lectura con IA de documentos de un vehículo (póliza o recibo de seguro, VTV, cédula) y estado del
 * seguro de cada vehículo. La lectura solo propone datos: el admin los revisa antes de guardar.
 */

export type ClaseDocVehiculo = "poliza_seguro" | "cupon_seguro" | "recibo_seguro" | "vtv" | "cedula" | "otro";

/** Una cuota que figura en un cupón del seguro. */
export type CuotaLeida = { vencimiento: string; monto: number | null; numero: string | null };

export type CamposDocVehiculo = {
  clase: ClaseDocVehiculo;
  compania: string | null;
  numero: string | null; // póliza / certificado / recibo
  vigenciaDesde: string | null; // YYYY-MM-DD
  vigenciaHasta: string | null; // YYYY-MM-DD
  fechaEmision: string | null; // YYYY-MM-DD (o fecha de pago en un recibo)
  monto: number | null;
  cobertura: string | null;
  titular: string | null;
  patente: string | null;
  marca: string | null;
  modelo: string | null;
  anio: number | null;
  motor: string | null;
  chasis: string | null;
  /** Cupones: cada cuota con su vencimiento (un archivo puede traer varias). */
  cuotas: CuotaLeida[];
};

/** Tipo de Documento (TIPOS_DOCUMENTO) que corresponde a lo leído. */
export const TIPO_POR_CLASE: Record<ClaseDocVehiculo, string> = {
  poliza_seguro: "seguro_vehiculo",
  cupon_seguro: "cupon_seguro",
  recibo_seguro: "pago_seguro",
  vtv: "vtv",
  cedula: "cedula",
  otro: "otro",
};

const PROMPT = `Sos un asistente que lee documentos de vehículos de una empresa de transporte argentina.
El archivo puede ser una póliza o certificado de cobertura de seguro, uno o varios cupones de pago de las cuotas del
seguro (avisos de vencimiento para pagar, todavía no pagados), un recibo/comprobante de pago del seguro (ya pagado),
una VTV/RTO, una cédula verde/azul u otro documento de un camión, semirremolque o acoplado.
Devolvé SOLO un objeto JSON (sin texto alrededor) con estas claves; usá null si un dato no figura:
{
  "clase": "poliza_seguro" | "cupon_seguro" | "recibo_seguro" | "vtv" | "cedula" | "otro",
  ("cupon_seguro" = cupón o boleta para pagar una cuota; "recibo_seguro" = constancia de que ya se pagó),
  "compania": nombre de la aseguradora o del organismo emisor,
  "numero": número de póliza (o de certificado/recibo si no hay póliza),
  "vigenciaDesde": "YYYY-MM-DD" inicio de vigencia/cobertura,
  "vigenciaHasta": "YYYY-MM-DD" fin de vigencia/cobertura o vencimiento (en un cupón: el vencimiento de la cuota),
  "fechaEmision": "YYYY-MM-DD" fecha de emisión (en un recibo o comprobante de pago: la fecha en que se pagó),
  "monto": importe total pagado o premio, como número sin separador de miles,
  "cobertura": tipo de cobertura (p. ej. "Responsabilidad civil", "Terceros completo"),
  "titular": asegurado o titular,
  "patente": dominio del vehículo,
  "marca": marca del vehículo,
  "modelo": modelo del vehículo,
  "anio": año del modelo como número,
  "motor": número de motor,
  "chasis": número de chasis / VIN / cuadro,
  "cuotas": en cupones, TODAS las cuotas que figuren: [{ "vencimiento": "YYYY-MM-DD", "monto": número, "numero": "n° de cuota o null" }]; si no es cupón, []
}
Si el documento lista varios vehículos, tomá el primero. Copiá motor y chasis exactamente, sin espacios.`;

const CLASES: ClaseDocVehiculo[] = ["poliza_seguro", "cupon_seguro", "recibo_seguro", "vtv", "cedula", "otro"];

/** "2026-03-15", "15/03/2026" o "15-03-26" → "YYYY-MM-DD"; null si no es una fecha válida. */
export function fechaISO(v: unknown): string | null {
  const s = str(v, 40);
  if (!s) return null;
  let y: number, m: number, d: number;
  let r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (r) [y, m, d] = [+r[1], +r[2], +r[3]];
  else {
    r = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
    if (!r) return null;
    [d, m, y] = [+r[1], +r[2], +r[3]];
    if (y < 100) y += 2000;
  }
  const f = new Date(Date.UTC(y, m - 1, d));
  if (isNaN(f.getTime()) || f.getUTCMonth() !== m - 1 || y < 1990 || y > 2100) return null;
  return f.toISOString().slice(0, 10);
}

/** Número de motor/chasis: mayúsculas, sin espacios ni guiones. */
function codigo(v: unknown): string | null {
  const s = str(v, 40)?.toUpperCase().replace(/[\s.-]/g, "") ?? null;
  return s && /^[A-Z0-9]{4,30}$/.test(s) ? s : null;
}

export function parsearDocVehiculo(raw: string): CamposDocVehiculo | null {
  const j = extraerJSON(raw);
  if (!j) return null;
  const clase = CLASES.includes(j.clase as ClaseDocVehiculo) ? (j.clase as ClaseDocVehiculo) : "otro";
  const anio = num(j.anio);
  const monto = num(j.monto);
  return {
    clase,
    compania: str(j.compania, 120),
    numero: str(j.numero, 60),
    vigenciaDesde: fechaISO(j.vigenciaDesde),
    vigenciaHasta: fechaISO(j.vigenciaHasta),
    fechaEmision: fechaISO(j.fechaEmision),
    monto: monto != null && monto > 0 && monto < 1e10 ? Math.round(monto * 100) / 100 : null,
    cobertura: str(j.cobertura, 120),
    titular: str(j.titular, 120),
    patente: normalizarPatente(j.patente),
    marca: str(j.marca, 60),
    modelo: str(j.modelo, 80),
    anio: anio != null && Number.isInteger(anio) && anio >= 1950 && anio <= 2100 ? anio : null,
    motor: codigo(j.motor),
    chasis: codigo(j.chasis),
    cuotas: parsearCuotas(j.cuotas),
  };
}

/** Cuotas leídas de un cupón: fecha válida, sin repetidas, hasta 24. */
export function parsearCuotas(v: unknown): CuotaLeida[] {
  if (!Array.isArray(v)) return [];
  const out = new Map<string, CuotaLeida>();
  for (const c of v) {
    const o = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
    const vencimiento = fechaISO(o.vencimiento);
    if (!vencimiento) continue;
    const m = num(o.monto);
    out.set(vencimiento, {
      vencimiento,
      monto: m != null && m > 0 && m < 1e10 ? Math.round(m * 100) / 100 : null,
      numero: str(o.numero, 20),
    });
  }
  return [...out.values()].sort((a, b) => a.vencimiento.localeCompare(b.vencimiento)).slice(0, 24);
}

export async function leerDocVehiculo(archivo: Buffer, mediaType: string) {
  const r = await visionIA(archivo, mediaType, PROMPT, "oroblanco");
  return { campos: parsearDocVehiculo(r.raw), ...r };
}

export type EstadoPagoSeguro = "al_dia" | "por_vencer" | "impago" | "sin_cupones";

/** Una cuota del seguro (un cupón) y si ya quedó cubierta por un pago. */
export type CuotaSeguro = {
  documentoId: string | null;
  vence: string; // ISO
  monto: number | null;
  numero: string | null;
  pagada: boolean;
  /** Fecha del pago que la cubre. */
  pagoFecha: string | null;
};

export type PagoRegistrado = {
  documentoId: string | null; // null = fecha declarada antes en la ficha (campo viejo)
  fecha: string; // ISO
  monto: number | null;
  comprobante: boolean; // tiene archivo
};

export type EstadoSeguro = {
  /**
   * Al día = póliza vigente Y ningún cupón vencido sin pagar. Los cupones dicen cuándo vence cada
   * cuota; los pagos (comprobante o declarados a mano) las van cancelando, de la más vieja a la más nueva.
   */
  estado: "al_dia" | "por_vencer" | "vencido" | "sin_seguro" | "sin_cupones" | "impago";
  /** La compañía del vehículo (campo "Compañía de seguro" de la ficha); si está vacío, la de la póliza. */
  compania: string | null;
  /** Compañía según la última póliza cargada, si difiere de `compania` (para avisar). */
  companiaPoliza: string | null;
  vence: string | null; // ISO: fin de vigencia de la póliza
  dias: number | null;
  pago: EstadoPagoSeguro;
  cuotas: CuotaSeguro[];
  pagos: PagoRegistrado[];
  /** Cupones vencidos sin pago. */
  impagas: number;
  /** Próximo cupón sin pagar. */
  proximo: { vence: string; monto: number | null; dias: number } | null;
  ultimoPago: string | null; // ISO
};

type DocSeguro = {
  id?: string;
  tipo: string;
  vencimiento: Date | string | null;
  fecha?: Date | string | null;
  createdAt?: Date | string | null;
  emisor?: string | null;
  monto?: number | null;
  numero?: string | null;
  archivoUrl?: string | null;
};

const DIA = 86_400_000;
const diaUTC = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
/** Días para avisar que un cupón está por vencer. */
export const AVISO_CUPON_DIAS = 7;

/**
 * Aplica los pagos a los cupones, del más viejo al más nuevo. Un pago con monto cubre tantos cupones
 * como alcance (al menos uno); sin monto, cubre un cupón.
 */
export function aplicarPagos(cupones: Omit<CuotaSeguro, "pagada" | "pagoFecha">[], pagos: PagoRegistrado[]): CuotaSeguro[] {
  const cuotas: CuotaSeguro[] = [...cupones]
    .sort((a, b) => a.vence.localeCompare(b.vence))
    .map((c) => ({ ...c, pagada: false, pagoFecha: null }));
  let k = 0;
  for (const p of [...pagos].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    if (k >= cuotas.length) break;
    let resto = p.monto;
    do {
      cuotas[k].pagada = true;
      cuotas[k].pagoFecha = p.fecha;
      if (resto != null && cuotas[k].monto != null) resto -= cuotas[k].monto!;
      k++;
    } while (k < cuotas.length && resto != null && cuotas[k].monto != null && resto >= cuotas[k].monto! * 0.99);
  }
  return cuotas;
}

export function estadoSeguro(
  docs: DocSeguro[],
  ciaSeguro: string | null = null,
  /** Fecha de pago que se cargó antes en la ficha (campo viejo): cuenta como un pago declarado ese día. */
  pagoDeclaradoViejo: Date | string | null = null,
  ahora = new Date()
): EstadoSeguro {
  const hoy = diaUTC(ahora);
  const polizas = docs
    .filter((d) => d.tipo === "seguro_vehiculo" && d.vencimiento)
    .sort((a, b) => new Date(b.vencimiento!).getTime() - new Date(a.vencimiento!).getTime());
  const ult = polizas[0];

  const cupones = docs
    .filter((d) => d.tipo === "cupon_seguro" && d.vencimiento)
    .map((d) => ({ documentoId: d.id ?? null, vence: new Date(d.vencimiento!).toISOString(), monto: d.monto ?? null, numero: d.numero ?? null }));
  const pagos: PagoRegistrado[] = docs
    .filter((d) => d.tipo === "pago_seguro" && (d.fecha || d.createdAt))
    .map((d) => ({ documentoId: d.id ?? null, fecha: new Date((d.fecha ?? d.createdAt)!).toISOString(), monto: d.monto ?? null, comprobante: !!d.archivoUrl }));
  if (pagoDeclaradoViejo) pagos.push({ documentoId: null, fecha: new Date(pagoDeclaradoViejo).toISOString(), monto: null, comprobante: false });

  const cuotas = aplicarPagos(cupones, pagos);
  const impagas = cuotas.filter((c) => !c.pagada && diaUTC(new Date(c.vence)) < hoy).length;
  const sig = cuotas.find((c) => !c.pagada && diaUTC(new Date(c.vence)) >= hoy);
  const proximo = sig ? { vence: sig.vence, monto: sig.monto, dias: Math.round((diaUTC(new Date(sig.vence)) - hoy) / DIA) } : null;
  const pago: EstadoPagoSeguro = !cuotas.length ? "sin_cupones" : impagas ? "impago" : proximo && proximo.dias <= AVISO_CUPON_DIAS ? "por_vencer" : "al_dia";
  const ultimoPago = pagos.map((p) => p.fecha).sort().at(-1) ?? null;
  const datosPago = { pago, cuotas, pagos: pagos.sort((a, b) => b.fecha.localeCompare(a.fecha)), impagas, proximo, ultimoPago };

  if (!ult) return { estado: "sin_seguro", compania: ciaSeguro, companiaPoliza: null, vence: null, dias: null, ...datosPago };
  const e = estadoVencimiento(ult.vencimiento, "seguro_vehiculo", ahora);
  const estado: EstadoSeguro["estado"] =
    e.estado === "vencido" ? "vencido"
    : pago === "impago" ? "impago"
    : pago === "sin_cupones" ? "sin_cupones"
    : e.estado === "por_vencer" || pago === "por_vencer" ? "por_vencer"
    : "al_dia";
  return {
    estado,
    compania: ciaSeguro || ult.emisor || null,
    companiaPoliza: ult.emisor && !mismaCompania(ult.emisor, ciaSeguro) ? ult.emisor : null,
    vence: new Date(ult.vencimiento!).toISOString(),
    dias: e.dias,
    ...datosPago,
  };
}

export const SELECT_DOC_SEGURO = {
  id: true, tipo: true, vencimiento: true, fecha: true, createdAt: true, emisor: true, monto: true, numero: true, archivoUrl: true,
} as const;
export const TIPOS_SEGURO = ["seguro_vehiculo", "cupon_seguro", "pago_seguro"];

/** Estado del seguro de varios vehículos con una sola consulta. */
export async function estadosSeguro(vehiculos: { id: string; ciaSeguro: string | null; seguroPagoHasta?: Date | null }[]) {
  const docs = await prisma.documento.findMany({
    where: { tipo: { in: TIPOS_SEGURO }, vehiculoId: { in: vehiculos.map((v) => v.id) } },
    select: { ...SELECT_DOC_SEGURO, vehiculoId: true },
  });
  const out: Record<string, EstadoSeguro> = {};
  for (const v of vehiculos) {
    out[v.id] = estadoSeguro(docs.filter((d) => d.vehiculoId === v.id), v.ciaSeguro, v.seguroPagoHasta ?? null);
  }
  return out;
}

/**
 * Deja el campo "Compañía de seguro" del vehículo igual a la de su póliza/recibo más vigente (la de
 * vencimiento más lejano con emisor). Si es la misma compañía escrita distinto, respeta lo que había.
 * Se llama cada vez que se carga, edita o borra un documento de seguro del vehículo.
 */
export async function sincronizarCiaSeguro(vehiculoId: string | null | undefined): Promise<void> {
  if (!vehiculoId) return;
  const [v, ult] = await Promise.all([
    prisma.vehiculo.findUnique({ where: { id: vehiculoId }, select: { ciaSeguro: true } }),
    prisma.documento.findFirst({
      where: { vehiculoId, tipo: "seguro_vehiculo", vencimiento: { not: null }, emisor: { not: null } },
      orderBy: { vencimiento: "desc" },
      select: { emisor: true },
    }),
  ]);
  if (!v || !ult?.emisor || (v.ciaSeguro && mismaCompania(v.ciaSeguro, ult.emisor))) return;
  await prisma.vehiculo.update({ where: { id: vehiculoId }, data: { ciaSeguro: ult.emisor } });
}
