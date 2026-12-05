// Número visible del viaje (V-0001): listado, buscador por número y detalle.
import { db } from "./db";
import { cargar, expect, test } from "./fixtures";

test("el listado muestra el número y el buscador encuentra un viaje por 'V-n' o 'n'", async ({ page, erroresConsola }) => {
  // Uno de los viajes iguales del seed (FC LOGISTICA → Córdoba, $1.400.000): el número los distingue.
  const v = await db().viaje.findFirst({ where: { cliente: "FC LOGISTICA SA" }, orderBy: { numero: "desc" } });
  expect(v).not.toBeNull();
  const etiqueta = `V-${String(v!.numero).padStart(4, "0")}`;

  await cargar(page, "/admin/viajes?periodo=todo");
  const lista = page.locator("ul.md\\:hidden li, table tbody tr").filter({ visible: true });
  await expect(page.getByText(etiqueta).filter({ visible: true }).first()).toBeVisible();

  const buscar = page.getByPlaceholder(/Buscar: V-12/);
  for (const q of [`V-${v!.numero}`, String(v!.numero)]) {
    await buscar.fill(q);
    await expect(page.getByText(etiqueta).filter({ visible: true }).first()).toBeVisible();
    // Solo el viaje buscado (en el celular, más el contador "1 viaje").
    await expect(lista.filter({ hasText: /V-\d{4}/ })).toHaveCount(1);
  }

  await page.getByText(etiqueta).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/admin/viajes/${v!.id}`));
  await expect(page.getByText(etiqueta).first()).toBeVisible();
  expect(erroresConsola).toEqual([]);
});
