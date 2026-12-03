import { prisma } from "./prisma";
import { extraerJSON, normalizarPatente, num, str, visionIA } from "./eir";
import { estadoVencimiento } from "./vencimientos";
import { mismaCompania } from "./companias";

/**
 * Lectura con IA de documentos de un vehículo (póliza o recibo de seguro, VTV, cédula) y estado del
 * seguro de cada vehículo. La lectura solo propone datos: el admin los revisa antes de guardar.
 */

export type ClaseDocVehiculo = "poliza_seguro" | "recibo_seguro" | "vtv" | "cedula" | "otro";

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
};

/** Tipo de Documento (TIPOS_DOCUMENTO) que corresponde a lo leído. */
export const TIPO_POR_CLASE: Record<ClaseDocVehiculo, string> = {
  poliza_seguro: "seguro_vehiculo",
  recibo_seguro: "seguro_vehiculo",
  vtv: "vtv",
  cedula: "cedula",
  otro: "otro",
};

const PROMPT = `Sos un asistente que lee documentos de vehículos de una empresa de transporte argentina.
El archivo puede ser una póliza o certificado de cobertura de seguro, un recibo/comprobante de pago del seguro,
una VTV/RTO, una cédula verde/azul u otro documento de un camión, semirremolque o acoplado.
Devolvé SOLO un objeto JSON (sin texto alrededor) con estas claves; usá null si un dato no figura:
{
  "clase": "poliza_seguro" | "recibo_seguro" | "vtv" | "cedula" | "otro",
  "compania": nombre de la aseguradora o del organismo emisor,
  "numero": número de póliza (o de certificado/recibo si no hay póliza),
  "vigenciaDesde": "YYYY-MM-DD" inicio de vigencia/cobertura,
  "vigenciaHasta": "YYYY-MM-DD" fin de vigencia/cobertura o vencimiento (en un recibo: hasta cuándo cubre lo pagado),
  "fechaEmision": "YYYY-MM-DD" fecha de emisión (en un recibo, fecha de pago),
  "monto": importe total pagado o premio, como número sin separador de miles,
  "cobertura": tipo de cobertura (p. ej. "Responsabilidad civil", "Terceros completo"),
  "titular": asegurado o titular,
  "patente": dominio del vehículo,
  "marca": marca del vehículo,
  "modelo": modelo del vehículo,
  "anio": año del modelo como número,
  "motor": número de motor,
  "chasis": número de chasis / VIN / cuadro
}
Si el documento lista varios vehículos, tomá el primero. Copiá motor y chasis exactamente, sin espacios.`;

const CLASES: ClaseDocVehiculo[] = ["poliza_seguro", "recibo_seguro", "vtv", "cedula", "otro"];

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
  };
}

export async function leerDocVehiculo(archivo: Buffer, mediaType: string) {
  const r = await visionIA(archivo, mediaType, PROMPT, "oroblanco");
  return { campos: parsearDocVehiculo(r.raw), ...r };
}

export type EstadoSeguro = {
  estado: "al_dia" | "por_vencer" | "vencido" | "sin_seguro";
  /** La compañía del vehículo (campo "Compañía de seguro" de la ficha); si está vacío, la de la póliza. */
  compania: string | null;
  /** Compañía según la última póliza/recibo cargado, si difiere de `compania` (para avisar). */
  companiaPoliza: string | null;
  vence: string | null; // ISO
  dias: number | null;
};

/**
 * Estado del seguro a partir de los documentos seguro_vehiculo: manda el de vencimiento más lejano
 * (una póliza renovada o un recibo pagado extienden la cobertura).
 */
export function estadoSeguro(
  docs: { tipo: string; vencimiento: Date | string | null; emisor?: string | null }[],
  ciaSeguro: string | null = null,
  ahora = new Date()
): EstadoSeguro {
  const seguros = docs
    .filter((d) => d.tipo === "seguro_vehiculo" && d.vencimiento)
    .sort((a, b) => new Date(b.vencimiento!).getTime() - new Date(a.vencimiento!).getTime());
  const ult = seguros[0];
  if (!ult) return { estado: "sin_seguro", compania: ciaSeguro, companiaPoliza: null, vence: null, dias: null };
  const e = estadoVencimiento(ult.vencimiento, "seguro_vehiculo", ahora);
  return {
    estado: e.estado === "vencido" ? "vencido" : e.estado === "por_vencer" ? "por_vencer" : "al_dia",
    compania: ciaSeguro || ult.emisor || null,
    companiaPoliza: ult.emisor && !mismaCompania(ult.emisor, ciaSeguro) ? ult.emisor : null,
    vence: new Date(ult.vencimiento!).toISOString(),
    dias: e.dias,
  };
}

/** Estado del seguro de varios vehículos con una sola consulta. */
export async function estadosSeguro(vehiculos: { id: string; ciaSeguro: string | null }[]) {
  const docs = await prisma.documento.findMany({
    where: { tipo: "seguro_vehiculo", vehiculoId: { in: vehiculos.map((v) => v.id) } },
    select: { vehiculoId: true, tipo: true, vencimiento: true, emisor: true },
  });
  const out: Record<string, EstadoSeguro> = {};
  for (const v of vehiculos) out[v.id] = estadoSeguro(docs.filter((d) => d.vehiculoId === v.id), v.ciaSeguro);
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
