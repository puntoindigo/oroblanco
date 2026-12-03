// Relevamiento de DocUX (solo lectura): entra, recorre los enlaces del menú y guarda capturas, texto
// visible y las respuestas JSON de su API en ~/.local/share/oroblanco-docux/relevamiento (fuera del repo).
// No hace clic en botones ni envía formularios salvo el de login.
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { credencialDocux } from "./credencial.mjs";
import { login } from "./login.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "/home/diego/projects/admin/node_modules/playwright");
const OUT = path.join(os.homedir(), ".local/share/oroblanco-docux/relevamiento");
fs.mkdirSync(OUT, { recursive: true, mode: 0o700 });

const { usuario, clave } = credencialDocux();
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
let n = 0;
page.on("response", async (r) => {
  const ct = r.headers()["content-type"] || "";
  if (!ct.includes("json")) return;
  const url = r.url();
  if (/login|auth|token/i.test(url)) return fs.appendFileSync(path.join(OUT, "api.txt"), `${r.request().method()} ${url} (auth: no se guarda el cuerpo)\n`);
  try {
    const body = await r.text();
    const f = `api-${String(++n).padStart(3, "0")}.json`;
    fs.writeFileSync(path.join(OUT, f), body);
    fs.appendFileSync(path.join(OUT, "api.txt"), `${r.request().method()} ${url} -> ${f} (${body.length} b)\n`);
  } catch {}
});

await page.goto("https://docs.tpr.com.ar/", { waitUntil: "networkidle" });
await login(page, usuario, clave);
if (await page.$('input[type="password"]')) {
  await page.screenshot({ path: path.join(OUT, "login-fallido.png") });
  console.error("El login no pasó (¿usuario/contraseña?). Captura en", OUT);
  await b.close();
  process.exit(3);
}

async function volcar(nombre) {
  await page.screenshot({ path: path.join(OUT, `${nombre}.png`), fullPage: true });
  fs.writeFileSync(path.join(OUT, `${nombre}.txt`), `${page.url()}\n\n${await page.innerText("body")}`);
}
await volcar("00-inicio");

const links = await page.$$eval("a[href]", (as) =>
  [...new Map(as.map((a) => [a.href, (a.innerText || a.title || "").trim().slice(0, 60)])).entries()]
);
fs.writeFileSync(path.join(OUT, "links.txt"), links.map(([h, t]) => `${t}\t${h}`).join("\n"));
// Rutas del menú de DocUX (de CommonApi/Menu/menu); se pueden pasar otras por argumento.
const RUTAS = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["/habilitaciones", "/estado-documentacion", "/entidades", "/documentaciones-por-entidades", "/gestion-documentacion"];
const propios = RUTAS.map((r) => [`https://docs.tpr.com.ar${r}`, r.replace(/\W+/g, "_")]);
let i = 0;
for (const [href, txt] of propios) {
  if (/logout|salir|cerrar|eliminar|borrar|delete/i.test(txt)) continue;
  try {
    await page.goto(href, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(1500);
    await volcar(`${String(++i).padStart(2, "0")}-${txt.replace(/[^\w]+/g, "_").slice(0, 30) || "pag"}`);
  } catch (e) {
    fs.appendFileSync(path.join(OUT, "errores.txt"), `${href}: ${e.message}\n`);
  }
}
await b.close();
console.log(`Listo: ${i} páginas y ${n} respuestas JSON en ${OUT}`);
