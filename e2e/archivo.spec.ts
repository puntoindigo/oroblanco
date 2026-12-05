// Archivo de viajes (lib/viajes-archivo.ts) y montos solo en Plata (lib/permisos.ts).
import { db } from "./db";
import { cargar, expect, test } from "./fixtures";

test("archivar, ver en el chip Archivados, completar datos y desarchivar", async ({ page, erroresConsola }, info) => {
  // Un placeholder como los del seed viejo, con su factura (la factura no se toca).
  const sufijo = `${info.project.name}-${Date.now()}`;
  const v = await db().viaje.create({
    data: { cliente: `PLACEHOLDER ${sufijo}`, estado: "FACTURADO", origen: "Sin registrar", destino: "Sin registrar", precio: 1_210_000 },
  });
  const etiqueta = `V-${String(v.numero).padStart(4, "0")}`;

  // Archivar desde el detalle.
  await cargar(page, `/admin/viajes/${v.id}`);
  await page.getByRole("button", { name: "Archivar", exact: true }).click();
  await page.locator("#archivo-motivo").fill("Cargado automáticamente de prueba");
  await page.getByRole("button", { name: "Archivar", exact: true }).click();
  await expect(page.getByText("Cargado automáticamente de prueba")).toBeVisible();
  await expect(page.getByRole("button", { name: /Desarchivar/ })).toBeVisible();
  expect((await db().viaje.findUnique({ where: { id: v.id } }))?.archivado).toBe(true);

  // Listado: no aparece salvo con el chip "Archivados".
  await cargar(page, "/admin/viajes?periodo=todo");
  await expect(page.getByText(`PLACEHOLDER ${sufijo}`)).toHaveCount(0);
  await page.getByRole("link", { name: /Archivados/ }).click();
  await expect(page).toHaveURL(/archivados=1/);
  await expect(page.getByText(etiqueta).filter({ visible: true }).first()).toBeVisible();

  // Completar datos: origen/destino y desarchiva.
  await cargar(page, `/admin/viajes/${v.id}`);
  await page.getByRole("button", { name: /Completar datos/ }).click();
  await page.locator("#archivo-origen").fill("Santa Fe");
  await page.locator("#archivo-destino").fill("Córdoba");
  await page.getByRole("button", { name: /Guardar y desarchivar/ }).click();
  await expect
    .poll(async () => {
      const d = await db().viaje.findUnique({ where: { id: v.id } });
      return d && { archivado: d.archivado, archivadoMotivo: d.archivadoMotivo, origen: d.origen, destino: d.destino };
    })
    .toEqual({ archivado: false, archivadoMotivo: null, origen: "Santa Fe", destino: "Córdoba" });
  await expect(page.getByText(/^Archivado:/)).toHaveCount(0);

  await db().viaje.delete({ where: { id: v.id } });
  expect(erroresConsola).toEqual([]);
});

test("el inicio no muestra montos y la rentabilidad vive en Plata", async ({ page, erroresConsola }) => {
  await cargar(page, "/admin");
  const pendiente = page.locator("section[aria-labelledby='h-pendiente']");
  await expect(pendiente.getByText(/viajes? por facturar/)).toBeVisible();
  await expect(pendiente).not.toContainText("$");

  // El link viejo del tablero redirige a Plata → Reportes.
  await cargar(page, "/admin/operaciones?tab=rentabilidad");
  await expect(page).toHaveURL(/\/admin\/reportes\/rentabilidad/);
  await expect(page.getByRole("heading", { name: "Rentabilidad" })).toBeVisible();
  expect(erroresConsola).toEqual([]);
});
