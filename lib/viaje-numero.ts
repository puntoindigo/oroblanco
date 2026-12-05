// Número visible del viaje: Viaje.numero (correlativo) → "V-0012". Sirve para distinguir viajes iguales
// (mismo cliente, ruta e importe, p.ej. varios "Flete local" del mismo monto).

/** 12 → "V-0012" (al menos 4 dígitos; 12345 → "V-12345"). */
export function formatNumeroViaje(numero: number | null | undefined): string {
  if (numero == null || !Number.isFinite(numero)) return "";
  return `V-${String(Math.trunc(numero)).padStart(4, "0")}`;
}

/**
 * Interpreta lo que alguien escribe para buscar un viaje por número: "V-12", "v12", "V 0012", "#12", "12".
 * Devuelve el número o null si el texto no es un número de viaje.
 */
export function parseNumeroViaje(texto: string | null | undefined): number | null {
  const m = /^\s*(?:v\s*-?\s*|#\s*)?0*(\d{1,9})\s*$/i.exec(texto ?? "");
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? n : null;
}

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Buscador de viajes: si el texto es un número de viaje ("V-12", "12") busca ese número exacto; si no,
 * busca el texto (sin acentos ni mayúsculas) en cliente, empresa y ruta.
 */
export function coincideBusquedaViaje(
  v: { numero: number; cliente: string; empresa?: string | null; origen: string; destino: string },
  q: string
): boolean {
  const t = q.trim();
  if (!t) return true;
  const n = parseNumeroViaje(t);
  if (n != null) return v.numero === n;
  const texto = sinAcentos(t);
  return [v.cliente, v.empresa ?? "", v.origen, v.destino].some((c) => sinAcentos(c).includes(texto));
}
