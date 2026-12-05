// Smoke: login de prueba, la home carga y cada sección de la navegación carga sin errores.
import { cargar, expect, test } from "./fixtures";
import { ADMIN_EMAIL } from "../scripts/dev-db/env.mjs";

test.describe("login de prueba", () => {
  test.use({ autenticado: false });

  test("sin sesión /admin manda al login local y vuelve logueado", async ({ page }) => {
    await page.goto("/admin");
    // El middleware redirige a ACCOUNTS_URL (fake-accounts local, nunca el real).
    await expect(page).toHaveURL(/localhost:\d+\/login\?redirect=/);
    await page.locator("#entrar").click();
    await expect(page).toHaveURL(/\/admin\/?$/);
    // El email del admin aparece en el sidebar (en móvil puede estar en el menú cerrado).
    await expect(page.getByText(ADMIN_EMAIL).first()).toBeAttached();
  });
});

test("la home carga sin errores", async ({ page, erroresConsola }) => {
  await cargar(page, "/admin");
  await expect(page.locator("main")).toBeVisible();
  expect(erroresConsola).toEqual([]);
});

/** Links internos del admin presentes en el layout (sidebar / menú móvil / home). */
async function linksAdmin(page: import("@playwright/test").Page) {
  const hrefs = await page.$$eval("a[href^='/admin']", (as) => as.map((a) => a.getAttribute("href") ?? ""));
  return [...new Set(hrefs.map((h) => h.split(/[?#]/)[0]))]
    .filter((h) => h && !/\/(logout|login)\b/.test(h))
    // Solo secciones (no fichas con id de la DB, que dependen del seed y se prueban aparte).
    .filter((h) => h.split("/").length <= 4)
    .sort();
}

test("cada sección de la navegación carga sin errores de consola", async ({ page, erroresConsola }) => {
  test.setTimeout(10 * 60_000); // en `next dev` la primera visita a cada ruta compila
  await cargar(page, "/admin");
  const links = await linksAdmin(page);
  expect(links.length, "la navegación no tiene links").toBeGreaterThan(3);

  const fallas: string[] = [];
  for (const href of links) {
    await test.step(href, async () => {
      erroresConsola.length = 0;
      try {
        await cargar(page, href);
      } catch (e) {
        fallas.push(`${href}: ${String(e).split("\n")[0]}`);
        return;
      }
      if (erroresConsola.length) fallas.push(`${href}: ${erroresConsola.join(" | ").slice(0, 400)}`);
    });
  }
  expect(fallas, `secciones con problemas:\n${fallas.join("\n")}`).toEqual([]);
});
