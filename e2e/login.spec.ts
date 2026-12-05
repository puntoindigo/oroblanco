// /admin/login no puede entrar en loop de redirect (antes lo envolvía app/admin/layout.tsx, que sin
// sesión redirige a /admin/login → ERR_TOO_MANY_REDIRECTS). Ver docs/QA.md.
import { expect, test } from "./fixtures";
import { sessionCookie } from "../scripts/dev-db/env.mjs";

test.use({ autenticado: false });

const cookie = (value: string) => ({ name: "pi_session", value, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" as const });

test("sin cookie: /admin/login responde 200 con el botón de entrar", async ({ page, erroresConsola }) => {
  const r = await page.goto("/admin/login");
  expect(r?.status()).toBe(200);
  await expect(page.getByRole("link", { name: /Continuar con cuenta de Punto Indigo/i })).toBeVisible();
  expect(erroresConsola).toEqual([]);
});

test("cookie inválida: /admin/login no entra en loop", async ({ page, context }) => {
  await context.addCookies([cookie("basura.firma-invalida")]);
  const r = await page.request.get("/admin/login", { maxRedirects: 0 });
  expect(r.status()).toBe(200);
  // /admin con cookie inválida termina en el login (un solo salto), no en ERR_TOO_MANY_REDIRECTS.
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByRole("link", { name: /Continuar con cuenta de Punto Indigo/i })).toBeVisible();
});

test("sesión válida de una cuenta no autorizada: muestra el aviso, sin loop", async ({ page, context }) => {
  await context.addCookies([cookie(sessionCookie({ email: "otra-app@puntoindigo.test", name: "Sin permiso" }))]);
  const r = await page.request.get("/admin/login", { maxRedirects: 0 });
  expect(r.status()).toBe(200);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByText(/no est[aá] autorizada/i)).toBeVisible();
});

test("con sesión válida /admin/login lleva al panel", async ({ page, context }) => {
  await context.addCookies([cookie(sessionCookie())]);
  await page.goto("/admin/login");
  await expect(page).toHaveURL(/\/admin\/?$/);
});
