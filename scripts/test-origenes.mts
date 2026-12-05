// Tests puros del chequeo de Origin de proxy.ts (lib/app-url.ts).
// Uso: npx tsx scripts/test-origenes.mts
import { origenesPermitidos, origenPermitido, origenPublico } from "../lib/app-url";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};

// ── Producción (Vercel, deployment de producción)
const prod = {
  NODE_ENV: "production",
  NEXT_PUBLIC_APP_URL: "https://oroblanco.puntoindigo.com",
  VERCEL_URL: "oroblanco-abc123-puntoindigo.vercel.app",
  VERCEL_PROJECT_PRODUCTION_URL: "oroblanco.puntoindigo.com",
};
const p = origenesPermitidos(prod);
const okProd = (o: string) => origenPermitido(o, p, prod);
ok(okProd("https://oroblanco.puntoindigo.com"), "prod: dominio del ecosistema");
ok(okProd("https://transporteoroblanco.com"), "prod: dominio propio");
ok(okProd("https://www.transporteoroblanco.com"), "prod: www del dominio propio");
ok(okProd("https://oroblanco-abc123-puntoindigo.vercel.app"), "prod: URL del propio deployment");
ok(!okProd("http://localhost:3000"), "prod: localhost NO");
ok(!okProd("https://otra.puntoindigo.com"), "prod: otra app del ecosistema NO");
ok(!okProd("https://atacante.vercel.app"), "prod: otro *.vercel.app NO");
ok(!okProd("http://oroblanco.puntoindigo.com"), "prod: http (sin TLS) NO");
ok(!okProd("https://transporteoroblanco.com.evil.com"), "prod: sufijo engañoso NO");
ok(!okProd("null"), "prod: Origin null NO");

// ── Preview de Vercel (NODE_ENV también es production)
const preview = {
  NODE_ENV: "production",
  VERCEL_URL: "oroblanco-git-feat-pwa-xyz-puntoindigo.vercel.app",
  VERCEL_BRANCH_URL: "oroblanco-git-feat-pwa-puntoindigo.vercel.app",
};
const pv = origenesPermitidos(preview);
ok(origenPermitido("https://oroblanco-git-feat-pwa-xyz-puntoindigo.vercel.app", pv, preview), "preview: URL del deployment");
ok(origenPermitido("https://oroblanco-git-feat-pwa-puntoindigo.vercel.app", pv, preview), "preview: URL de la rama");
ok(!origenPermitido("https://oroblanco-git-otra-puntoindigo.vercel.app", pv, preview), "preview: otro preview NO");

// ── Desarrollo
const dev = { NODE_ENV: "development", NEXT_PUBLIC_APP_URL: "http://localhost:3000" };
const d = origenesPermitidos(dev);
ok(origenPermitido("http://localhost:3000", d, dev), "dev: localhost:3000");
ok(origenPermitido("http://localhost:3100", d, dev), "dev: localhost en otro puerto (QA_PORT)");
ok(origenPermitido("http://127.0.0.1:3000", d, dev), "dev: 127.0.0.1");
ok(!origenPermitido("http://localhost.evil.com", d, dev), "dev: host engañoso NO");
ok(!origenPermitido("https://otra.puntoindigo.com", d, dev), "dev: otra app del ecosistema NO");

// ── Origen del QR de alta de celulares: el dominio por el que entró el admin
ok(origenPublico("transporteoroblanco.com", "https", prod) === "https://transporteoroblanco.com", "qr: dominio propio");
ok(origenPublico("oroblanco.puntoindigo.com", "https", prod) === "https://oroblanco.puntoindigo.com", "qr: dominio del ecosistema");
ok(origenPublico("oroblanco.puntoindigo.com", "http", prod) === "https://oroblanco.puntoindigo.com", "qr: prod siempre https");
ok(origenPublico("oroblanco-abc123-puntoindigo.vercel.app", "https", prod) === "https://oroblanco.puntoindigo.com", "qr: prod *.vercel.app NO");
ok(origenPublico("localhost:3000", "http", prod) === "https://oroblanco.puntoindigo.com", "qr: prod localhost NO");
ok(origenPublico("evil.com/x", "https", prod) === "https://oroblanco.puntoindigo.com", "qr: host inválido NO");
ok(origenPublico("localhost:3137", "http:", dev) === "http://localhost:3137", "qr: dev localhost con puerto");
ok(origenPublico("192.168.1.29:3137", "http", dev) === "http://192.168.1.29:3137", "qr: dev IP de la red");

console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTodo ok");
process.exit(fallas ? 1 : 0);
