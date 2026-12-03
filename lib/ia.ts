import { leerSecreto } from "./config-secreto";

export const IA_BASE_URL = (process.env.IA_API_URL || "https://ia.puntoindigo.com").replace(/\/+$/, "");
export const IA_SITE_ID = "oroblanco";
export const IA_SECRETO_DB = "IA_SITE_KEY";

/**
 * Credenciales candidatas para el gateway, en orden: la clave provisionada con el botón de
 * /admin/integraciones (DB) y después las variables de entorno (IA_API_SECRET / INTERNAL_SECRET).
 */
export async function iaCredenciales(): Promise<{ valor: string; origen: "db" | "env" }[]> {
  const db = await leerSecreto(IA_SECRETO_DB);
  const env = [process.env.IA_API_SECRET ?? "", ...(process.env.INTERNAL_SECRET ?? "").split(",")]
    .map((s) => s.trim())
    .filter(Boolean);
  const out: { valor: string; origen: "db" | "env" }[] = [];
  if (db) out.push({ valor: db, origen: "db" });
  for (const v of new Set(env)) if (v !== db) out.push({ valor: v, origen: "env" });
  return out;
}

/** Verifica una credencial contra el gateway sin gastar tokens. */
export async function iaWhoami(credencial: string): Promise<{ ok: boolean; site: string | null; status: number }> {
  try {
    const res = await fetch(`${IA_BASE_URL}/api/v1/site-keys/whoami`, {
      headers: { "x-puntoindigo-ia-secret": credencial },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; site?: string | null };
    return { ok: res.ok && !!data.ok, site: data.site ?? null, status: res.status };
  } catch {
    return { ok: false, site: null, status: 0 };
  }
}

/**
 * POST al gateway probando las credenciales en orden; si una da 401 pasa a la siguiente
 * (así una variable de entorno vieja no bloquea la clave provisionada).
 */
export async function iaFetch(path: string, body: unknown, timeoutMs: number): Promise<Response> {
  const creds = await iaCredenciales();
  if (creds.length === 0) throw new Error("IA no configurada: conectala en /admin/integraciones");
  let ultima: Response | null = null;
  for (const c of creds) {
    ultima = await fetch(`${IA_BASE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-puntoindigo-ia-secret": c.valor },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (ultima.status !== 401) return ultima;
  }
  return ultima!;
}
