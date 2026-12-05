// Celulares de la flota: el admin da de alta un celular para el camión AE123BC (chofer Gómez), el
// celular nuevo abre el link de alta (viewport móvil, GPS simulado), se vincula, manda la ubicación y
// ve su viaje. Después: el código no sirve dos veces y la baja revoca el token.
import { devices } from "@playwright/test";
import { cargar, expect, test } from "./fixtures";
import { db } from "./db";

// Rosario centro (fuera de la geocerca de TPR).
const GPS = { latitude: -32.9468, longitude: -60.6393 };

test("alta de celular: QR → instalar → GPS → vincular → listo → app", async ({ page, browser, baseURL, erroresConsola }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "el flujo del celular se prueba en el proyecto móvil");
  test.setTimeout(4 * 60_000);

  // ── Admin: dar de alta
  await cargar(page, "/admin/flota/celulares");
  await page.getByRole("button", { name: "Dar de alta celular" }).click();
  await page.getByLabel("Camión").selectOption({ label: "AE123BC · Tractor" });
  await page.getByLabel("Chofer").selectOption({ label: "Marcelo Gómez" });
  await page.getByRole("button", { name: "Generar QR de alta" }).click();
  await expect(page.getByRole("img", { name: "Código QR de alta" }).locator("svg")).toBeVisible();
  const link = (await page.getByTestId("link-alta").textContent())!.trim();
  const codigo = (await page.getByTestId("codigo-alta").textContent())!.trim();
  expect(link).toMatch(/\/alta\/[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{2}$/);
  // Nada de datos personales en la URL.
  expect(link).not.toMatch(/gomez|g%C3%B3mez|AE123BC/i);
  await page.getByRole("button", { name: "Listo" }).click();

  // ── Celular nuevo (sin sesión de admin), con permiso de GPS
  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL, locale: "es-AR" });
  await ctx.grantPermissions(["geolocation"], { origin: baseURL });
  await ctx.setGeolocation(GPS);
  const cel = await ctx.newPage();
  const errores: string[] = [];
  cel.on("pageerror", (e) => errores.push(e.message));

  await cel.goto(new URL(link).pathname);
  await expect(cel).toHaveURL(/\/celular\/alta\/[2-9A-Z]{10}$/);
  // Manifest propio con el alta pendiente como start_url.
  const manifest = await cel.locator("link[rel='manifest']").getAttribute("href");
  expect(manifest).toContain("/celular/manifest.webmanifest?alta=");
  const m = await (await cel.request.get(manifest!)).json();
  expect(m).toMatchObject({ id: "/celular", scope: "/celular", display: "standalone" });
  expect(m.start_url).toMatch(/^\/celular\/alta\//);

  // a) No está instalada (pestaña común): paso de instalación; seguimos sin instalar.
  await expect(cel.getByRole("heading", { name: "Instalá la app" })).toBeVisible();
  await cel.getByRole("button", { name: "Seguir sin instalar" }).click();
  // b) GPS ya concedido → c) vincular
  await expect(cel.getByText("Camión AE123BC")).toBeVisible();
  await cel.getByRole("button", { name: "Vincular celular" }).click();
  // d) Listo + prueba de envío
  await expect(cel.getByRole("heading", { name: "Listo" })).toBeVisible();
  await cel.getByRole("button", { name: "Probar envío" }).click();
  await expect(cel.getByText("La oficina recibió la ubicación")).toBeVisible();

  const d = await db().dispositivo.findFirst({ where: { vehiculo: { patente: "AE123BC" }, activo: true }, orderBy: { createdAt: "desc" } });
  expect(d?.tokenHash).toBeTruthy();
  expect(d?.altaCodigoHash).toBeNull();
  expect(d?.ultimaLat).toBeCloseTo(GPS.latitude, 3);
  expect(d?.gpsPermiso).toBe("concedido");
  const token = await cel.evaluate(() => localStorage.getItem("ob_celular_token"));
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect((await ctx.cookies()).find((c) => c.name === "ob_celular")?.httpOnly).toBe(true);

  // App: viaje del camión/chofer (Gómez tiene uno EN_TPR con contenedor) y botones del chofer.
  await cel.getByRole("button", { name: "Abrir la app" }).click();
  await expect(cel).toHaveURL(/\/celular$/);
  await expect(cel.getByText("Viaje actual")).toBeVisible();
  await expect(cel.getByText("MSKU1234565")).toBeVisible();
  await expect(cel.getByText("Foto del EIR").first()).toBeVisible();
  await expect(cel.getByText(/Ubicación activa|Buscando señal/)).toBeVisible();

  // El mismo código no sirve dos veces.
  const re = await cel.request.post("/api/dispositivos/alta", { data: { codigo } });
  expect(re.status()).toBe(410);

  // ── Admin: aparece activo; baja revoca el token
  await cargar(page, "/admin/flota/celulares");
  const tarjeta = page.getByTestId("celular").filter({ hasText: d!.nombre }).first();
  await expect(tarjeta.getByText("Activo")).toBeVisible();
  await expect(tarjeta.getByText(/Última señal/)).toBeVisible();
  page.once("dialog", (dl) => dl.accept());
  await tarjeta.getByRole("button", { name: /Dar de baja/ }).click();
  await expect.poll(async () => (await db().dispositivo.findUnique({ where: { id: d!.id } }))?.activo).toBe(false);
  const est = await cel.request.get("/api/dispositivos/estado", { headers: { Authorization: `Bearer ${token}` } });
  expect(est.status()).toBe(401);
  await cel.reload();
  await expect(cel.getByText("Celular dado de baja")).toBeVisible();

  expect(errores).toEqual([]);
  expect(erroresConsola).toEqual([]);
  await ctx.close();
});

test("link de alta inválido o vencido", async ({ page }) => {
  await page.goto("/alta/ZZZZ-ZZZZ-ZZ");
  await expect(page.getByText("Este código no sirve")).toBeVisible();
  const r = await page.request.post("/api/dispositivos/ping", { data: { lat: 1, lng: 1 } });
  expect(r.status()).toBe(401);
});
