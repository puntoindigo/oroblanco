// Alta de viaje rápido (stream "voz", /admin/viajes/rapido).
// Los locators son a propósito tolerantes (rol + texto); si la UI final usa otros textos, ajustar acá.
import { db } from "./db";
import { cargar, expect, test } from "./fixtures";

const RUTA = "/admin/viajes/rapido";
const TEXTO = "3 Fc de Flete a Córdoba 1.400.000 cada viaje";

test("pegar el mensaje de WhatsApp crea 3 viajes a Córdoba de $1.400.000", async ({ page, erroresConsola }) => {
  const antes = new Date();
  const previos = await db().viaje.count({ where: { destino: { contains: "rdoba", mode: "insensitive" } } });

  await cargar(page, RUTA);
  await page.getByPlaceholder(/viajes a C[oó]rdoba/i).fill(TEXTO);
  await page.getByRole("button", { name: "Interpretar" }).click();

  // Vista previa: cantidad, destino y precio reconocidos (en local no hay IA: usa el lector básico).
  await expect(page.getByText("×3")).toBeVisible();
  await expect(page.getByRole("button", { name: /Destino\s*C[oó]rdoba/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Precio\s*\$\s*1\.400\.000/i })).toBeVisible();

  // "Fc" (2 letras) el lector básico no lo vincula solo a propósito: se elige el cliente existente del chip.
  const chipCliente = page.getByRole("button", { name: /^Cliente/i });
  if (await chipCliente.getByText("Falta").count()) {
    await chipCliente.click();
    await page.getByPlaceholder("Buscar por nombre o CUIT").fill("Fc");
    await page.getByRole("button", { name: /Fc Log[ií]stica/i }).first().click();
  }
  await expect(chipCliente).toContainText(/Fc Log[ií]stica|FC LOGISTICA/i);

  await page.getByRole("button", { name: "Crear 3 viajes" }).click();
  await expect(page.getByText("3 viajes creados")).toBeVisible();
  await expect(page.getByText(/V-\d{4}/)).toHaveCount(3);

  const nuevos = await db().viaje.findMany({
    where: { createdAt: { gte: antes }, destino: { contains: "rdoba", mode: "insensitive" } },
    include: { clienteRel: true },
  });
  expect(nuevos).toHaveLength(3);
  expect(new Set(nuevos.map((v) => v.numero)).size).toBe(3);
  for (const v of nuevos) {
    expect(v.precio).toBe(1_400_000);
    // "Fc" tiene que resolverse al cliente existente FC LOGISTICA SA (no crear uno nuevo).
    expect(v.clienteRel?.nombre ?? v.cliente).toMatch(/FC/i);
  }
  expect(await db().viaje.count({ where: { destino: { contains: "rdoba", mode: "insensitive" } } })).toBe(previos + 3);
  expect(await db().cliente.count({ where: { nombre: { contains: "FC", mode: "insensitive" } } })).toBe(1);
  expect(erroresConsola).toEqual([]);
});
