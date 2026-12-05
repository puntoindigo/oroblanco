// Configuración de la DB local de QA y de la sesión de prueba. TODO es local y de prueba:
// nunca apunta a Neon ni a accounts.puntoindigo.com. Se puede pisar con variables QA_*.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Raíz del repo: se busca hacia arriba desde el cwd (sin import.meta, porque Playwright transpila este
// archivo a CommonJS cuando lo importan los e2e).
function raiz() {
  for (let d = process.cwd(); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, "scripts", "dev-db", "env.mjs"))) return d;
    if (path.dirname(d) === d) throw new Error("dev-db: correr desde adentro del repo");
  }
}
export const ROOT = raiz();
export const DIR = path.join(ROOT, "scripts", "dev-db");
export const DATA_DIR = process.env.QA_PG_DIR ?? path.join(DIR, ".data", "pg");

export const PG_PORT = Number(process.env.QA_PG_PORT ?? 54329);
export const PG_USER = "oroblanco";
export const PG_PASSWORD = "oroblanco-local";
export const PG_DB = process.env.QA_PG_DB ?? "oroblanco_qa";
export const APP_PORT = Number(process.env.QA_PORT ?? 3000);
export const ACCOUNTS_PORT = Number(process.env.QA_ACCOUNTS_PORT ?? 3999);

export const DATABASE_URL = `postgresql://${PG_USER}:${PG_PASSWORD}@127.0.0.1:${PG_PORT}/${PG_DB}?schema=public`;

// Usuario admin de prueba (ver docs/QA.md). El secreto solo firma cookies de esta DB local.
export const ADMIN_EMAIL = "admin@oroblanco.test";
export const ADMIN_NAME = "Admin de Prueba";
export const PI_SESSION_SECRET = "qa-local-pi-session-secret-no-usar-en-produccion";

/** Variables que necesita la app para correr contra la DB local. Pisan cualquier .env. */
export function appEnv() {
  return {
    DATABASE_URL,
    POSTGRES_PRISMA_URL: DATABASE_URL,
    DATABASE_URL_UNPOOLED: DATABASE_URL,
    PI_SESSION_SECRET,
    ADMIN_ALLOWED_EMAILS: ADMIN_EMAIL,
    ACCOUNTS_URL: `http://localhost:${ACCOUNTS_PORT}`,
    NEXT_PUBLIC_APP_URL: `http://localhost:${APP_PORT}`,
    CONFIG_ENCRYPTION_KEY: "qa-local-config-key-no-usar-en-produccion",
    IP_HASH_SALT: "qa-local-salt",
    INTERNAL_SECRET: "qa-local-internal",
    TPR_SYNC_SECRET: "qa-local-tpr",
    // Vacíos a propósito: sin Blob, IA, ARCA producción, mails.
    BLOB_READ_WRITE_TOKEN: "",
    IA_API_URL: "",
    IA_API_SECRET: "",
    ARCA_PRODUCCION_HABILITADA: "",
    RESEND_API_KEY: "",
    NEXT_TELEMETRY_DISABLED: "1",
  };
}

/** Corta si la URL no es local: evita cualquier db push / reset contra una base real. */
export function assertLocal(url = DATABASE_URL) {
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    throw new Error(`dev-db: la URL no es local (${host}); no se toca.`);
  }
}

const b64 = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Cookie pi_session válida (mismo formato que lib/pi-session.ts) para el admin de prueba. */
export function sessionCookie({ email = ADMIN_EMAIL, name = ADMIN_NAME, horas = 24 * 7 } = {}) {
  const body = b64(JSON.stringify({ email, name, picture: null, exp: Math.floor(Date.now() / 1000) + horas * 3600 }));
  const sig = b64(crypto.createHmac("sha256", PI_SESSION_SECRET).update(body).digest());
  return `${body}.${sig}`;
}
