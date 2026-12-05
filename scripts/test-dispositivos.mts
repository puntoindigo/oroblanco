// Tests de los celulares de la flota: códigos de alta (formato, un solo uso, vencimiento), tokens y
// revocación. La parte pura corre siempre; la parte con base corre solo si la DB local de QA está
// prendida y con el schema (npm run db:local), nunca contra otra base.
// Uso: npx tsx scripts/test-dispositivos.mts
import {
  VENCE_ALTA_MS,
  bateriaValida,
  codigoCanjeable,
  estadoAlta,
  generarCodigo,
  gpsPermisoValido,
  hashSecreto,
  haceCorto,
  normalizarCodigo,
  nuevoTokenDispositivo,
  senalMasReciente,
  tokenDispositivoValido,
} from "../lib/dispositivos-calculo";
import { DATABASE_URL, appEnv, assertLocal } from "./dev-db/env.mjs";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};

const AHORA = new Date("2026-12-05T08:00:00Z");

// ── Códigos de alta
{
  const c = generarCodigo();
  ok(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{2}$/.test(c), `formato XXXX-XXXX-XX (${c})`);
  ok(!/[01ILOU]/.test(c), "sin caracteres confundibles");
  ok(normalizarCodigo(c) === c.replace(/-/g, ""), "normaliza sacando guiones");
  ok(normalizarCodigo(c.toLowerCase().replace("-", " ")) === c.replace(/-/g, ""), "acepta minúsculas y espacios");
  ok(normalizarCodigo("ABCD-EFGH-I1") === null, "rechaza caracteres fuera del alfabeto");
  ok(normalizarCodigo("ABCD") === null && normalizarCodigo(null) === null && normalizarCodigo(123) === null, "rechaza largo o tipo inválido");
  const muchos = new Set(Array.from({ length: 2000 }, generarCodigo));
  ok(muchos.size === 2000, "2000 códigos sin repetir");
  ok(hashSecreto("ABC") === hashSecreto("ABC") && hashSecreto("ABC") !== hashSecreto("ABD") && hashSecreto("ABC").length === 64, "hash sha256 hex determinístico");
  ok(VENCE_ALTA_MS === 24 * 3600_000, "el código vence a las 24 h");
}

// ── Canje (vencimiento, un solo uso, baja)
{
  const h = hashSecreto("K7M2QX9P3T");
  const vigente = { activo: true, altaCodigoHash: h, altaVence: new Date(AHORA.getTime() + 3600_000) };
  ok(codigoCanjeable(vigente, h, AHORA), "código vigente se puede canjear");
  ok(!codigoCanjeable(vigente, hashSecreto("OTRO"), AHORA), "código distinto no");
  ok(!codigoCanjeable({ ...vigente, altaVence: new Date(AHORA.getTime() - 1) }, h, AHORA), "código vencido no");
  ok(!codigoCanjeable({ ...vigente, altaVence: AHORA }, h, AHORA), "justo al vencer ya no");
  ok(!codigoCanjeable({ ...vigente, altaCodigoHash: null }, h, AHORA), "código ya usado (borrado) no");
  ok(!codigoCanjeable({ ...vigente, activo: false }, h, AHORA), "celular dado de baja no");
  ok(!codigoCanjeable(null, h, AHORA), "sin celular no");
}

// ── Estado del alta
{
  const base = { activo: true, tokenHash: null, altaCodigoHash: "x", altaVence: new Date(AHORA.getTime() + 1000) };
  ok(estadoAlta(base, AHORA) === "pendiente", "con código vigente → pendiente");
  ok(estadoAlta({ ...base, altaVence: new Date(AHORA.getTime() - 1000) }, AHORA) === "vencido", "código vencido sin canjear → vencido");
  ok(estadoAlta({ ...base, tokenHash: "t", altaCodigoHash: null, altaVence: null }, AHORA) === "activo", "canjeado → activo");
  ok(estadoAlta({ ...base, tokenHash: "t" }, AHORA) === "activo", "activo con código nuevo pendiente sigue activo");
  ok(estadoAlta({ ...base, activo: false, tokenHash: null }, AHORA) === "baja", "dado de baja → baja");
  ok(estadoAlta({ ...base, altaCodigoHash: null, altaVence: null }, AHORA) === "sin_codigo", "sin código ni token");
}

// ── Tokens y datos del celular
{
  const t = nuevoTokenDispositivo();
  ok(tokenDispositivoValido(t) && t.length === 43, "token de 32 bytes en base64url (43 caracteres)");
  ok(nuevoTokenDispositivo() !== t, "tokens distintos");
  ok(!tokenDispositivoValido("a".repeat(32)), "un token de viaje (32) no sirve como token de celular");
  ok(!tokenDispositivoValido(null) && !tokenDispositivoValido(`${"a".repeat(42)}+`), "rechaza null y caracteres raros");
  ok(gpsPermisoValido("denegado") === "denegado" && gpsPermisoValido("si") === null, "permiso de GPS válido");
  ok(bateriaValida(55.4) === 55 && bateriaValida(-1) === null && bateriaValida(null) === null && bateriaValida("") === null, "batería 0–100");
  ok(haceCorto(new Date(AHORA.getTime() - 5 * 60_000), AHORA.getTime()) === "hace 5 min", "hace 5 min");
  ok(haceCorto(null, AHORA.getTime()) === "nunca", "nunca");
  type Senal = { at: Date | null; lat: number | null; lng: number | null };
  const viejo: Senal = { at: new Date(AHORA.getTime() - 3600_000), lat: 1, lng: 1 };
  const nuevo: Senal = { at: new Date(AHORA.getTime() - 60_000), lat: 2, lng: 2 };
  ok(senalMasReciente(viejo, nuevo).lat === 2 && senalMasReciente(nuevo, viejo).lat === 2, "gana la señal más reciente");
  ok(senalMasReciente({ at: null, lat: null, lng: null }, nuevo).lat === 2 && senalMasReciente(viejo, null).lat === 1, "señal sin fecha pierde");
}

// ── Con base (DB local de QA)
async function conBase() {
  assertLocal(DATABASE_URL);
  Object.assign(process.env, appEnv(), { NODE_ENV: "test" });
  const { prisma } = await import("../lib/prisma");
  try {
    await Promise.race([
      prisma.$queryRawUnsafe(`SELECT 1 FROM "Dispositivo" LIMIT 1`),
      new Promise((_, mal) => setTimeout(() => mal(new Error("timeout")), 4000)),
    ]);
  } catch {
    console.log("(DB local apagada o sin schema: se saltean los checks con base; `npm run db:local` para correrlos)");
    await prisma.$disconnect().catch(() => {});
    return;
  }
  const { canjearCodigo, dispositivoPorToken, nuevoCodigoAlta, rotarToken } = await import("../lib/dispositivos");
  const d = await prisma.dispositivo.create({ data: { nombre: "TEST celular (test-dispositivos)" } });
  try {
    const { codigo } = await nuevoCodigoAlta(d.id);
    const [a, b] = await Promise.all([canjearCodigo(codigo, {}), canjearCodigo(codigo, {})]);
    ok(!!a !== !!b, "dos canjes simultáneos del mismo código: gana uno solo");
    const r = a ?? b!;
    ok((await dispositivoPorToken(r.token))?.id === d.id, "el token canjeado autentica al celular");
    const fila = await prisma.dispositivo.findUnique({ where: { id: d.id } });
    ok(fila?.tokenHash === hashSecreto(r.token) && !fila?.tokenHash?.includes(r.token), "en la base queda solo el hash del token");
    ok(fila?.altaCodigoHash === null, "el código se borra al canjearlo");
    ok((await canjearCodigo(codigo, {})) === null, "el mismo código no sirve dos veces");

    // Vencimiento: código nuevo canjeado 25 h después.
    const { codigo: c2 } = await nuevoCodigoAlta(d.id, AHORA);
    ok((await canjearCodigo(c2, {}, new Date(AHORA.getTime() + 25 * 3600_000))) === null, "código vencido (25 h) no se canjea");
    ok((await dispositivoPorToken(r.token))?.id === d.id, "un código nuevo sin canjear no corta el token actual");

    // Cambio de celular: canjear un código nuevo revoca el token anterior.
    const { codigo: c3 } = await nuevoCodigoAlta(d.id);
    const r3 = await canjearCodigo(c3, { plataforma: "android", instalada: true, gpsPermiso: "concedido" });
    ok(!!r3 && (await dispositivoPorToken(r.token)) === null, "al canjear otro código el token viejo deja de servir");

    // Recuperación por cookie: rota el token.
    const rot = await rotarToken(d.id, r3!.token);
    ok(!!rot && (await dispositivoPorToken(r3!.token)) === null && (await dispositivoPorToken(rot))?.id === d.id, "recuperar rota el token");

    // Baja: revoca token y código.
    const { codigo: c4 } = await nuevoCodigoAlta(d.id);
    await prisma.dispositivo.update({ where: { id: d.id }, data: { activo: false, tokenHash: null, altaCodigoHash: null, altaVence: null } });
    ok((await dispositivoPorToken(rot)) === null, "dado de baja: el token no sirve");
    ok((await canjearCodigo(c4, {})) === null, "dado de baja: el código pendiente no sirve");
  } finally {
    await prisma.dispositivo.delete({ where: { id: d.id } }).catch(() => {});
    await prisma.$disconnect();
  }
}

await conBase();

console.log(fallas ? `\n${fallas} FALLAS` : "\nTodo ok");
process.exit(fallas ? 1 : 0);
