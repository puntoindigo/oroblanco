// Dominio propio de la app (fuera de .puntoindigo.com): ahí la sesión llega por ticket de accounts
// (/api/auth/sso) y la cookie pi_session es propia del host. En *.puntoindigo.com sigue la cookie
// compartida del ecosistema.
export const DOMINIOS_PROPIOS = ["transporteoroblanco.com", "www.transporteoroblanco.com"];

export function hostDe(hostHeader: string | null | undefined): string {
  return (hostHeader ?? "").split(":")[0].toLowerCase();
}

export function esDominioPropio(host: string): boolean {
  return DOMINIOS_PROPIOS.includes(host);
}

/** URL base para armar redirects de vuelta (login/logout), según el host por el que se entró. */
export function appBaseUrl(host: string, fallbackOrigin?: string): string {
  if (esDominioPropio(host)) return `https://${host}`;
  return process.env.NEXT_PUBLIC_APP_URL ?? fallbackOrigin ?? "https://oroblanco.puntoindigo.com";
}

const ORIGEN_ECOSISTEMA = "https://oroblanco.puntoindigo.com";

function origenDe(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).origin;
  } catch {
    return null;
  }
}

/**
 * Orígenes desde los que se aceptan mutaciones (POST/PUT/PATCH/DELETE) a /api con cookies (ver proxy.ts).
 * Lista cerrada, sin comodines: los dominios reales, NEXT_PUBLIC_APP_URL y, en Vercel, las URLs de ESTE
 * deployment (VERCEL_URL, VERCEL_BRANCH_URL y VERCEL_PROJECT_PRODUCTION_URL, que Vercel setea en runtime;
 * así los previews andan sin aceptar *.vercel.app de cualquiera). Fuera de producción, localhost en cualquier puerto.
 */
export function origenesPermitidos(env: Record<string, string | undefined> = process.env): Set<string> {
  const origenes = new Set<string>([ORIGEN_ECOSISTEMA, ...DOMINIOS_PROPIOS.map((d) => `https://${d}`)]);
  for (const v of [env.NEXT_PUBLIC_APP_URL, env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]) {
    const o = origenDe(v);
    if (o && (o.startsWith("https://") || env.NODE_ENV !== "production")) origenes.add(o);
  }
  return origenes;
}

/** true si `origin` puede mutar /api. En desarrollo también acepta http://localhost / 127.0.0.1 en cualquier puerto. */
export function origenPermitido(origin: string, permitidos: Set<string>, env: Record<string, string | undefined> = process.env): boolean {
  if (permitidos.has(origin)) return true;
  return env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
