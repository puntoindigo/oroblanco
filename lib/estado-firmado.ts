import { createHmac, randomBytes, timingSafeEqual } from "crypto";

// "state" firmado para flujos de ida y vuelta (OAuth-like) sin guardar nada en la DB.

function firma(payload: string): string {
  const s = process.env.PI_SESSION_SECRET;
  if (!s) throw new Error("PI_SESSION_SECRET no configurada");
  return createHmac("sha256", s).update(`estado-v1:${payload}`).digest("base64url");
}

export function crearEstado(datos: Record<string, unknown>, ttlSeg = 600): string {
  const payload = Buffer.from(
    JSON.stringify({ ...datos, exp: Date.now() + ttlSeg * 1000, n: randomBytes(8).toString("base64url") })
  ).toString("base64url");
  return `${payload}.${firma(payload)}`;
}

export function verificarEstado<T extends Record<string, unknown>>(estado: string): T | null {
  const [payload, sig] = estado.split(".");
  if (!payload || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(firma(payload));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const datos = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as T & { exp: number };
    return datos.exp > Date.now() ? datos : null;
  } catch {
    return null;
  }
}
