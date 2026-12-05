// Archivo de viajes (Viaje.archivado). Lógica pura, sin Prisma ni red: se testea con
// `npx tsx scripts/test-archivo.mts`.
//
// Un viaje archivado no es operación real (p. ej. los "Sin registrar → Sin registrar" que el sistema creó solo,
// uno por factura, en deploys viejos). No aparece en: listados/tarjetas de viajes (salvo el chip "Archivados"),
// inicio, tablero de operaciones, por facturar, liquidaciones, asistente de consulta ni celular/chofer.
// Sus facturas quedan intactas y cuentan en Plata (la facturación es real).
// El script scripts/archivar-placeholders.mjs archiva los placeholders con el mismo texto de motivo.

/** `where` de Prisma para dejar afuera los archivados. Usarlo en todo listado operativo de viajes. */
export const NO_ARCHIVADO = { archivado: false } as const;

/** Origen/destino que ponía el seed viejo (prisma/seed-migrate-clientes.mjs, fase 3). */
export const SIN_REGISTRAR = "Sin registrar";

export const MOTIVO_ARCHIVO_MANUAL = "Archivado a mano";

/** ¿Es un viaje placeholder "Sin registrar → Sin registrar"? */
export function esPlaceholder(v: { origen: string | null; destino: string | null }): boolean {
  return v.origen?.trim() === SIN_REGISTRAR && v.destino?.trim() === SIN_REGISTRAR;
}

/** "A 0003-00000171" */
export function nroFactura(f: { tipo: string; puntoVenta: string | number; numero: string | number }): string {
  const pv = String(f.puntoVenta).replace(/\D/g, "").padStart(4, "0");
  const nro = String(f.numero).replace(/\D/g, "").padStart(8, "0");
  return `${String(f.tipo).trim()} ${pv}-${nro}`;
}

/** Motivo con el que se archiva un placeholder (mismo texto que el script). */
export function motivoPlaceholder(f: { tipo: string; puntoVenta: string | number; numero: string | number } | null): string {
  return f
    ? `Cargado automáticamente desde la factura ${nroFactura(f)}; sin origen/destino`
    : "Cargado automáticamente; sin factura ni origen/destino";
}

/** Motivo para guardar: el texto que escribió el usuario (recortado) o "Archivado a mano". */
export function normalizarMotivo(m: unknown): string {
  const s = typeof m === "string" ? m.trim().slice(0, 300) : "";
  return s || MOTIVO_ARCHIVO_MANUAL;
}

/** Filtro del listado de viajes (?archivados=1): los archivados solo se ven con ese chip. */
export function verArchivados(param: string | string[] | undefined): boolean {
  return (Array.isArray(param) ? param[0] : param) === "1";
}

export function whereListadoViajes(archivados: boolean): { archivado: boolean } {
  return { archivado: archivados };
}

/**
 * Cambios de un PATCH /api/viajes/[id] sobre el archivo. `archivado: true` archiva (con motivo),
 * `false` desarchiva y borra el motivo. undefined si el body no toca el archivo.
 */
export function datosArchivo(body: { archivado?: unknown; archivadoMotivo?: unknown }):
  | { archivado: boolean; archivadoMotivo: string | null }
  | undefined {
  if (body.archivado === true || body.archivado === "true") return { archivado: true, archivadoMotivo: normalizarMotivo(body.archivadoMotivo) };
  if (body.archivado === false || body.archivado === "false") return { archivado: false, archivadoMotivo: null };
  return undefined;
}
