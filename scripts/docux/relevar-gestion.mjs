// Relevamiento puntual (solo lectura): en "Gestión de documentación" y "Documentación por entidades"
// elige la entidad de Oro Blanco y registra qué consulta hace DocUX. No usa CARGA MÚLTIPLE ni modifica nada.
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { credencialDocux } from "./credencial.mjs";
import { login } from "./login.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "/home/diego/projects/admin/node_modules/playwright");
const OUT = path.join(os.homedir(), ".local/share/oroblanco-docux/relevamiento/gestion");
fs.mkdirSync(OUT, { recursive: true, mode: 0o700 });

const { usuario, clave } = credencialDocux();
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
let n = 0;
page.on("request", (r) => {
  if (r.url().includes(":2001/") && !/authenticate/i.test(r.url()))
    fs.appendFileSync(path.join(OUT, "req.txt"), `${r.method()} ${r.url()} ${r.method() === "POST" ? (r.postData() || "").slice(0, 500) : ""}\n`);
});
page.on("response", async (r) => {
  if (!r.url().includes(":2001/DocUXApi") || !(r.headers()["content-type"] || "").includes("json")) return;
  try {
    const body = await r.text();
    if (body.length > 2_000_000) return;
    const f = `r-${String(++n).padStart(3, "0")}.json`;
    fs.writeFileSync(path.join(OUT, f), body);
    fs.appendFileSync(path.join(OUT, "req.txt"), `   -> ${f} ${body.length} b\n`);
  } catch {}
});

await page.goto("https://docs.tpr.com.ar/", { waitUntil: "networkidle" });
await login(page, usuario, clave);

for (const ruta of ["/gestion-documentacion", "/documentaciones-por-entidades"]) {
  fs.appendFileSync(path.join(OUT, "req.txt"), `\n##### ${ruta}\n`);
  await page.goto(`https://docs.tpr.com.ar${ruta}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);
  const input = page.locator(".dx-selectbox input.dx-texteditor-input, .dx-dropdowneditor input.dx-texteditor-input").first();
  await input.click();
  await input.pressSequentially("oro blanco", { delay: 80 });
  await page.waitForTimeout(2500);
  const item = page.locator(".dx-list-item", { hasText: /ORO BLANCO/i }).first();
  if (await item.count()) await item.click();
  await page.waitForTimeout(3000);
  const aprobados = page.locator(".dx-checkbox", { hasText: /aprobados/i }).first();
  if (await aprobados.count()) { await aprobados.click(); await page.waitForTimeout(4000); }
  else {
    const chk = page.getByText(/Incluir documentos aprobados/i);
    if (await chk.count()) { await chk.click(); await page.waitForTimeout(4000); }
  }
  const buscar = page.locator(".dx-button", { hasText: /^\s*buscar\s*$/i }).first();
  if (await buscar.count()) {
    await buscar.click();
    await page.waitForTimeout(5000);
  }
  await page.screenshot({ path: path.join(OUT, `${ruta.slice(1)}.png`), fullPage: true });
  fs.writeFileSync(path.join(OUT, `${ruta.slice(1)}.txt`), await page.innerText("body"));
}
await b.close();
console.log("listo", n);
