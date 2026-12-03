import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

// Secretos guardados en la DB (provisionados con un botón desde /admin/integraciones).
// Cifrado AES-256-GCM con CONFIG_ENCRYPTION_KEY, propia de oroblanco (no el PI_SESSION_SECRET que
// comparte todo el ecosistema): un dump de la DB o el secreto de otro proyecto no alcanzan.

function clave(): Buffer {
  const base = process.env.CONFIG_ENCRYPTION_KEY;
  if (!base || base.length < 32) throw new Error("CONFIG_ENCRYPTION_KEY no configurada");
  return createHash("sha256").update(`oroblanco-config-secreto-v1:${base}`).digest();
}

function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", clave(), iv);
  const enc = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), enc.toString("base64url")].join(".");
}

function descifrar(valor: string): string | null {
  try {
    const [v, iv, tag, enc] = valor.split(".");
    if (v !== "v1") return null;
    const d = createDecipheriv("aes-256-gcm", clave(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

const cache = new Map<string, { valor: string | null; hasta: number }>();

export async function leerSecreto(nombre: string): Promise<string | null> {
  const c = cache.get(nombre);
  if (c && c.hasta > Date.now()) return c.valor;
  const row = await prisma.configSecreto.findUnique({ where: { clave: nombre } }).catch(() => null);
  const valor = row ? descifrar(row.valor) : null;
  cache.set(nombre, { valor, hasta: Date.now() + 60_000 });
  return valor;
}

export async function guardarSecreto(nombre: string, valor: string, meta?: Prisma.InputJsonValue) {
  const cifrado = cifrar(valor);
  await prisma.configSecreto.upsert({
    where: { clave: nombre },
    create: { clave: nombre, valor: cifrado, meta },
    update: { valor: cifrado, meta },
  });
  cache.delete(nombre);
}

export async function metaSecreto(nombre: string) {
  return prisma.configSecreto
    .findUnique({ where: { clave: nombre }, select: { meta: true, updatedAt: true } })
    .catch(() => null);
}
