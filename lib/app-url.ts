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
