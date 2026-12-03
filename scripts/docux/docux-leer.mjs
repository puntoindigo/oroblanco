// Lee de DocUX la documentación requerida de Oro Blanco (empresa, personas y vehículos) con su estado.
// Usa la misma consulta que la pantalla "Gestión de documentación" con "Incluir documentos aprobados".
// Solo lectura: no carga ni modifica nada en DocUX.
import { createRequire } from "node:module";
import { credencialDocux } from "./credencial.mjs";
import { login } from "./login.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "/home/diego/projects/admin/node_modules/playwright");

/** Lee DocUX; si falla (la página a veces tarda), reintenta una vez. */
export async function leerDocux(opts = {}) {
  try {
    return await leerUnaVez(opts);
  } catch (e) {
    console.error(`Primer intento falló (${e.message.split("\n")[0]}); reintento…`);
    return await leerUnaVez(opts);
  }
}

async function leerUnaVez({ entidad = "oro blanco" } = {}) {
  const { usuario, clave } = credencialDocux();
  const b = await chromium.launch();
  try {
    const page = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
    // Misma consulta que la pantalla, pero pidiendo también lo aprobado.
    await page.route("**/DocumentacionesRequeridas/getGestionDocsRequeridas", async (route) => {
      const body = JSON.parse(route.request().postData() || "{}");
      await route.continue({ postData: JSON.stringify({ ...body, IncluirDocumentacionAprobada: true }) });
    });
    await page.goto("https://docs.tpr.com.ar/", { waitUntil: "networkidle" });
    await login(page, usuario, clave);
    if (await page.locator('input[type="password"]').count()) throw new Error("DocUX rechazó el login (revisá la credencial oroblanco-docux)");

    await page.goto("https://docs.tpr.com.ar/gestion-documentacion", { waitUntil: "networkidle" });
    const respuesta = page.waitForResponse((r) => r.url().includes("getGestionDocsRequeridas"), { timeout: 60000 });
    respuesta.catch(() => {}); // si algo falla antes, que se vea ese error y no este
    const input = page.locator(".dx-selectbox input.dx-texteditor-input, .dx-dropdowneditor input.dx-texteditor-input").first();
    await input.click();
    await input.pressSequentially(entidad, { delay: 80 });
    await page.waitForTimeout(2500);
    const item = page.locator(".dx-list-item", { hasText: /ORO BLANCO/i }).first();
    if (await item.count()) await item.click();
    const r = await respuesta;
    if (!r.ok()) throw new Error(`DocUX respondió ${r.status()} a la consulta de documentación`);
    return await r.json();
  } finally {
    await b.close();
  }
}
