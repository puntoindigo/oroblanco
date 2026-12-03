import crypto from "crypto";

export interface PiSessionPayload {
  email: string;
  name: string | null;
  picture: string | null;
  exp: number;
  role?: string;
  adminProjects?: string[];
}

export const PI_SESSION_COOKIE_NAME = "pi_session";

const toB64 = (buf: Buffer | string) =>
  (Buffer.isBuffer(buf) ? buf : Buffer.from(buf, "utf8"))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const fromB64 = (s: string) => {
  const p = s.replace(/-/g, "+").replace(/_/g, "/");
  const pad = p.length % 4 ? 4 - (p.length % 4) : 0;
  return Buffer.from(p + "=".repeat(pad), "base64").toString("utf8");
};

export function verifyPiSessionCookie(token: string, secret: string): PiSessionPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = toB64(crypto.createHmac("sha256", secret).update(body).digest());
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  } catch {
    return null;
  }
  try {
    const p = JSON.parse(fromB64(body)) as PiSessionPayload;
    if (!p?.email || !p?.exp) return null;
    if (p.exp < Math.floor(Date.now() / 1000)) return null;
    return p;
  } catch {
    return null;
  }
}

const hmacB64 = (data: string, secret: string) => toB64(crypto.createHmac("sha256", secret).update(data).digest());

/** Firma un pi_session (mismo formato que accounts) para la cookie propia del dominio de la app. */
export function signPiSession(payload: PiSessionPayload, secret: string): string {
  const body = toB64(JSON.stringify(payload));
  return `${body}.${hmacB64(body, secret)}`;
}

export type SsoTicketPayload = Omit<PiSessionPayload, "exp"> & {
  typ: "pi-sso";
  aud: string;
  nonce: string;
  exp: number;
};

/**
 * Verifica el ticket de un solo uso que emite accounts para apps con dominio propio.
 * Firma con prefijo de dominio "pi-sso-ticket-v1." (un pi_session no valida como ticket ni al revés),
 * `aud` igual al host que lo recibe y no vencido. El reuso del `nonce` lo controla quien llama.
 */
export function verifySsoTicket(ticket: string, secret: string, host: string): SsoTicketPayload | null {
  const [body, sig] = ticket.split(".");
  if (!body || !sig || ticket.length > 4000) return null;
  const expected = hmacB64(`pi-sso-ticket-v1.${body}`, secret);
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  } catch {
    return null;
  }
  try {
    const p = JSON.parse(fromB64(body)) as SsoTicketPayload;
    if (p?.typ !== "pi-sso" || !p.email || !p.nonce || !p.exp) return null;
    if (String(p.aud).toLowerCase() !== host.toLowerCase()) return null;
    if (p.exp < Math.floor(Date.now() / 1000)) return null;
    return p;
  } catch {
    return null;
  }
}
