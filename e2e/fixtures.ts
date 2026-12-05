// Fixtures comunes de los e2e: sesión de admin de prueba, juntar errores de consola y helpers.
// `use` acá es el callback de fixtures de Playwright, no el hook de React.
/* eslint-disable react-hooks/rules-of-hooks */
import fs from "node:fs";
import path from "node:path";
import { test as base, expect, type Page } from "@playwright/test";
import { APP_PORT, ROOT, sessionCookie } from "../scripts/dev-db/env.mjs";

export { expect };

/** Ruido conocido que no es un error de la app. Agregar acá con un comentario de por qué. */
const RUIDO = [
  /Download the React DevTools/i,
  /\[HMR\]|\[Fast Refresh\]/i,
  /favicon\.ico/i,
  // Tiles del mapa (leaflet) desde internet: en local pueden fallar sin que sea un bug.
  /tile\.openstreetmap|basemaps\.cartocdn/i,
];

type Fixtures = {
  /** Si es false, el test arranca sin cookie de sesión. */
  autenticado: boolean;
  /** Errores de consola / excepciones no capturadas de la página durante el test. */
  erroresConsola: string[];
};

export const test = base.extend<Fixtures>({
  autenticado: [true, { option: true }],
  context: async ({ context, autenticado, baseURL }, use) => {
    if (autenticado) {
      await context.addCookies([
        { name: "pi_session", value: sessionCookie(), domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
      ]);
    }
    // El middleware solo acepta mutaciones /api con Origin http://localhost:3000. Si la app corre en otro
    // puerto (QA_PORT), reescribimos el Origin para poder probar igual.
    const puerto = new URL(baseURL ?? `http://localhost:${APP_PORT}`).port;
    if (puerto !== "3000") {
      await context.route("**/api/**", (route) => {
        const req = route.request();
        if (["GET", "HEAD", "OPTIONS"].includes(req.method())) return route.continue();
        return route.continue({ headers: { ...req.headers(), origin: "http://localhost:3000" } });
      });
    }
    await use(context);
  },
  erroresConsola: async ({ page }, use) => {
    const errores: string[] = [];
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      const t = m.text();
      if (RUIDO.some((r) => r.test(t) || r.test(m.location().url ?? ""))) return;
      errores.push(`console: ${t}`);
    });
    page.on("pageerror", (e) => errores.push(`pageerror: ${e.message}`));
    await use(errores);
  },
});

/**
 * Para specs de rutas que construye otro stream: si la página todavía no existe en app/ (o responde
 * 404), el test queda como fixme en vez de fallar. Cuando la ruta se integra, el test corre solo.
 * Se mira el archivo porque una ruta nueva puede caer en un segmento dinámico existente
 * (p.ej. /admin/viajes/rapido → /admin/viajes/[id]) y no dar 404.
 */
export async function fixmeSiNoExiste(page: Page, ruta: string) {
  const dir = path.join(ROOT, "app", ...ruta.split("/").filter(Boolean));
  const existe = ["page.tsx", "page.ts", "page.jsx", "page.js"].some((f) => fs.existsSync(path.join(dir, f)));
  test.fixme(!existe, `${ruta} todavía no existe: se activa cuando se integre el stream`);
  const r = await page.request.get(ruta, { maxRedirects: 0 });
  test.fixme(r.status() === 404, `${ruta} responde 404`);
}

/** Navega y verifica que la página respondió sin error del servidor ni overlay de error de Next. */
export async function cargar(page: Page, ruta: string) {
  const resp = await page.goto(ruta, { waitUntil: "domcontentloaded" });
  expect(resp, `sin respuesta en ${ruta}`).not.toBeNull();
  expect(resp!.status(), `status de ${ruta}`).toBeLessThan(400);
  await page.waitForLoadState("networkidle").catch(() => {});
  await expect(page.locator("nextjs-portal [data-nextjs-dialog], [data-nextjs-error-overlay]"), `overlay de error en ${ruta}`).toHaveCount(0);
  await expect(page.getByText(/Application error|Unhandled Runtime Error|Internal Server Error/i)).toHaveCount(0);
  return resp!;
}
