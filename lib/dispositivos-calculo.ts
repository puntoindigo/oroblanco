// Reglas puras (sin DB ni red) de los celulares de la flota: códigos de alta, tokens y estados.
// Se usan en lib/dispositivos.ts, en las rutas /api/dispositivos/* y en scripts/test-dispositivos.mts.
import { createHash, randomBytes, randomInt } from "crypto";

export { estadoAlta, haceCorto, senalMasReciente, type EstadoAlta } from "./dispositivos-estado";

/** El código de alta vence a las 24 h de generado. */
export const VENCE_ALTA_MS = 24 * 3600_000;

/** Cookie httpOnly con el token del celular (solo para las páginas /celular). */
export const COOKIE_DISPOSITIVO = "ob_celular";
export const COOKIE_DISPOSITIVO_PATH = "/celular";
/** 400 días: el máximo que aceptan los navegadores. */
export const COOKIE_DISPOSITIVO_MAX_AGE = 400 * 86_400;

/** Sin 0/O, 1/I/L ni U: se puede dictar o tipear sin confundirse. 31 símbolos × 10 = ~49 bits. */
const ALFABETO = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const LARGO_CODIGO = 10;

/** Código de alta legible, p. ej. "K7M2-QX9P-3T". */
export function generarCodigo(): string {
  let c = "";
  for (let i = 0; i < LARGO_CODIGO; i++) c += ALFABETO[randomInt(ALFABETO.length)];
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
}

/** Normaliza lo que tipeó/escaneó la persona: mayúsculas, sin guiones ni espacios. null si no tiene forma de código. */
export function normalizarCodigo(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const c = raw.toUpperCase().replace(/[\s-]/g, "");
  if (c.length !== LARGO_CODIGO) return null;
  for (const ch of c) if (!ALFABETO.includes(ch)) return null;
  return c;
}

/** Token del celular: 32 bytes aleatorios en base64url (43 caracteres). */
export function nuevoTokenDispositivo(): string {
  return randomBytes(32).toString("base64url");
}

export function tokenDispositivoValido(t: unknown): t is string {
  return typeof t === "string" && /^[A-Za-z0-9_-]{43}$/.test(t);
}

/** sha256 hex. Para códigos se hashea el código normalizado. */
export function hashSecreto(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

/** Un código se puede canjear si el celular sigue activo, el código coincide y no venció. */
export function codigoCanjeable(
  d: { activo: boolean; altaCodigoHash: string | null; altaVence: Date | null } | null,
  codigoHash: string,
  ahora: Date
): boolean {
  return (
    !!d &&
    d.activo &&
    d.altaCodigoHash === codigoHash &&
    !!d.altaVence &&
    d.altaVence.getTime() > ahora.getTime()
  );
}

export const GPS_PERMISOS = ["concedido", "denegado", "preguntar", "desconocido"] as const;
export type GpsPermiso = (typeof GPS_PERMISOS)[number];
export const PLATAFORMAS = ["android", "ios", "otro"] as const;

export function gpsPermisoValido(v: unknown): GpsPermiso | null {
  return typeof v === "string" && (GPS_PERMISOS as readonly string[]).includes(v) ? (v as GpsPermiso) : null;
}

export function plataformaValida(v: unknown): string | null {
  return typeof v === "string" && (PLATAFORMAS as readonly string[]).includes(v) ? v : null;
}

/** Batería 0–100 entera, o null. */
export function bateriaValida(v: unknown): number | null {
  const n = Number(v);
  if (v == null || v === "" || !Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n);
}
