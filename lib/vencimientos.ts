// Vencimientos de documentación de choferes y vehículos (VTV, licencia, psicoaptitud, seguros…).
// Las constantes y `estadoVencimiento` son puras (sirven en cliente y servidor); las funciones
// que consultan la DB están en lib/vencimientos-server.ts.

export type AplicaA = "chofer" | "vehiculo" | "ambos" | "ninguno";

export type TipoDocumento = {
  label: string;
  aplica: AplicaA;
  /** Días antes del vencimiento en que pasa a "por vencer". null = no vence. */
  alertaDias: number | null;
};

export const TIPOS_DOCUMENTO: Record<string, TipoDocumento> = {
  vtv: { label: "VTV", aplica: "vehiculo", alertaDias: 30 },
  seguro_vehiculo: { label: "Seguro vehículo (póliza)", aplica: "vehiculo", alertaDias: 30 },
  // Cuotas del seguro: el cupón dice cuándo vence cada cuota (vencimiento) y el pago (comprobante o
  // declarado a mano) dice cuándo se pagó (fecha). Su control se hace en lib/documento-vehiculo.ts.
  cupon_seguro: { label: "Cupón del seguro (cuota a pagar)", aplica: "vehiculo", alertaDias: null },
  pago_seguro: { label: "Pago del seguro (comprobante)", aplica: "vehiculo", alertaDias: null },
  habilitacion_municipal: { label: "Habilitación municipal", aplica: "vehiculo", alertaDias: 30 },
  matafuego: { label: "Matafuego", aplica: "vehiculo", alertaDias: 30 },
  cedula: { label: "Cédula verde/azul", aplica: "vehiculo", alertaDias: 30 },
  certificado_twistlocks: { label: "Certificado twistlocks", aplica: "vehiculo", alertaDias: 30 },
  licencia_profesional: { label: "Licencia profesional", aplica: "chofer", alertaDias: 60 },
  psicoaptitud: { label: "Psicoaptitud", aplica: "chofer", alertaDias: 60 },
  libreta_sanitaria: { label: "Libreta sanitaria", aplica: "chofer", alertaDias: 60 },
  seguro_vida: { label: "Seguro de vida", aplica: "chofer", alertaDias: 30 },
  // Accidentes personales: póliza propia del chofer o nómina de la empresa que lo nombra (ver lib/seguros.ts).
  seguro_ap: { label: "Seguro de accidentes personales (AP)", aplica: "chofer", alertaDias: 30 },
  credencial_tpr: { label: "Credencial TPR", aplica: "ambos", alertaDias: 30 },
  recibo_sueldo: { label: "Recibo sueldo", aplica: "chofer", alertaDias: null },
  gasto_combustible: { label: "Combustible", aplica: "vehiculo", alertaDias: null },
  comprobante_pago: { label: "Comprobante pago", aplica: "ninguno", alertaDias: null },
  art: { label: "ART — certificado / nómina", aplica: "ninguno", alertaDias: 30 },
  f931: { label: "F.931 ARCA (cargas sociales)", aplica: "ninguno", alertaDias: null },
  constancia_arca: { label: "Constancia ARCA / inscripción", aplica: "ninguno", alertaDias: null },
  seguro_carga: { label: "Seguro de carga / RC", aplica: "ninguno", alertaDias: 30 },
  habilitacion_empresa: { label: "Habilitación / registro de la empresa", aplica: "ninguno", alertaDias: 30 },
  dni: { label: "DNI", aplica: "chofer", alertaDias: 60 },
  alta_temprana: { label: "Alta temprana (ARCA)", aplica: "chofer", alertaDias: null },
  otro: { label: "Otro", aplica: "ambos", alertaDias: 30 },
};

/** Documentos mínimos que cada entidad activa debería tener cargados. */
export const OBLIGATORIOS = {
  chofer: ["licencia_profesional", "psicoaptitud"],
  vehiculo: ["vtv", "seguro_vehiculo"],
} as const;

export function labelTipo(tipo: string): string {
  return TIPOS_DOCUMENTO[tipo]?.label ?? tipo;
}

export type EstadoVto = "vencido" | "por_vencer" | "vigente" | "sin_fecha";

const DIA = 86_400_000;

/** Estado de un vencimiento hoy (comparación por día, en UTC como guarda el admin las fechas). */
export function estadoVencimiento(
  fecha: Date | string | null | undefined,
  tipo: string,
  ahora: Date = new Date()
): { estado: EstadoVto; dias: number | null } {
  if (!fecha) return { estado: "sin_fecha", dias: null };
  const f = new Date(fecha);
  if (isNaN(f.getTime())) return { estado: "sin_fecha", dias: null };
  const hoy = Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate());
  const vto = Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate());
  const dias = Math.round((vto - hoy) / DIA);
  if (dias < 0) return { estado: "vencido", dias };
  const ventana = TIPOS_DOCUMENTO[tipo]?.alertaDias ?? 30;
  return { estado: dias <= ventana ? "por_vencer" : "vigente", dias };
}

export const ESTADO_VTO_LABEL: Record<EstadoVto, string> = {
  vencido: "Vencido",
  por_vencer: "Por vencer",
  vigente: "Vigente",
  sin_fecha: "Sin vencimiento",
};

export const ESTADO_VTO_COLOR: Record<EstadoVto, string> = {
  vencido: "bg-red-100 text-red-700",
  por_vencer: "bg-yellow-100 text-yellow-800",
  vigente: "bg-green-100 text-green-800",
  sin_fecha: "bg-gray-100 text-gray-600",
};

export function textoDias(dias: number | null): string {
  if (dias == null) return "";
  if (dias < 0) return `venció hace ${-dias} d`;
  if (dias === 0) return "vence hoy";
  return `vence en ${dias} d`;
}

/** DD/MM/AAAA (fecha guardada a medianoche UTC). */
export function fechaCorta(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("es-AR", { timeZone: "UTC" });
}

/** "YYYY-MM-DD" | "DD/MM/AAAA" → Date a medianoche UTC (como guarda fechas el admin). */
export function parseFechaDoc(v: unknown): Date | null | "invalida" {
  if (v === undefined || v === null || v === "") return null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else {
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return "invalida";
    [d, mo, y] = [+m[1], +m[2], +m[3]];
  }
  const f = new Date(Date.UTC(y, mo - 1, d));
  if (isNaN(f.getTime()) || f.getUTCMonth() !== mo - 1 || y < 1990 || y > 2100) return "invalida";
  return f;
}
