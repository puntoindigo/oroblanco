// Listado por facturar (stream "facturar", /admin/facturar).
// Seed: viajes entregados sin factura de FC LOGISTICA (3 a Córdoba desde Santa Fe), AGROPAMPA y
// CEREALERA; los FACTURADO/COBRADO/CANCELADO/PRESUPUESTO no deben aparecer.
import { cargar, expect, test } from "./fixtures";

const RUTA = "/admin/facturar";

test("lista los viajes sin factura del seed y copia el pedido para la contadora", async ({ page, context, erroresConsola, browserName }) => {
  await cargar(page, RUTA);

  await expect(page.getByText(/FC LOG[IÍ]STICA|Fc Log[ií]stica/i).first()).toBeVisible();
  await expect(page.getByText(/CEREALERA DEL LITORAL|Cerealera del Litoral/i).first()).toBeVisible();
  // Viaje ya facturado (Factura 00000171, MSCU7654321) y el presupuesto de Pérez no van.
  await expect(page.getByText("MSCU7654321")).toHaveCount(0);
  await expect(page.getByText(/PEREZ JUAN CARLOS/i)).toHaveCount(0);

  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: /copiar/i }).first().click();
  const copiado = await page.evaluate(() => navigator.clipboard.readText());
  // La contadora pide fecha y ORIGEN (provincia) de cada viaje (Convenio Multilateral).
  expect(copiado).toMatch(/Santa Fe|Buenos Aires/);
  expect(copiado).toMatch(/\d{1,2}\/\d{1,2}/);
  // Cada viaje con su número: los viajes iguales (mismo cliente, ruta e importe) no parecen duplicados.
  expect(copiado).toMatch(/Viaje V-\d{4}/);
  await expect(page.getByText(/no son duplicados/).first()).toBeVisible();
  expect(erroresConsola).toEqual([]);
});
