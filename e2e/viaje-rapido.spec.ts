// Alta de viaje rápido (stream "voz", /admin/viajes/rapido). Queda fixme mientras la ruta no exista.
// Los locators son a propósito tolerantes (rol + texto); si la UI final usa otros textos, ajustar acá.
import { db } from "./db";
import { cargar, expect, fixmeSiNoExiste, test } from "./fixtures";

const RUTA = "/admin/viajes/rapido";
const TEXTO = "3 Fc de Flete a Córdoba 1.400.000 cada viaje";

test("pegar el mensaje de WhatsApp crea 3 viajes a Córdoba de $1.400.000", async ({ page, erroresConsola }) => {
  await fixmeSiNoExiste(page, RUTA);
  const antes = new Date();
  const previos = await db().viaje.count({ where: { destino: { contains: "rdoba", mode: "insensitive" } } });

  await cargar(page, RUTA);
  await page.getByRole("textbox").first().fill(TEXTO);

  // Algunas UIs interpretan al tipear; otras con un botón. Si hay botón de interpretar, usarlo.
  const interpretar = page.getByRole("button", { name: /interpretar|procesar|armar|analizar|siguiente|continuar/i });
  if (await interpretar.count()) await interpretar.first().click();

  // Vista previa: cliente, destino, cantidad y precio reconocidos.
  await expect(page.getByText(/Fc/i).first()).toBeVisible();
  await expect(page.getByText(/C[oó]rdoba/i).first()).toBeVisible();
  await expect(page.getByText(/1\.400\.000/).first()).toBeVisible();

  await page.getByRole("button", { name: /confirmar|crear|guardar|cargar/i }).first().click();
  await expect(page.getByText(/(3 viajes|creados|listo|guardad)/i).first()).toBeVisible();

  const nuevos = await db().viaje.findMany({
    where: { createdAt: { gte: antes }, destino: { contains: "rdoba", mode: "insensitive" } },
    include: { clienteRel: true },
  });
  expect(nuevos).toHaveLength(3);
  for (const v of nuevos) {
    expect(v.precio).toBe(1_400_000);
    // "Fc" tiene que resolverse al cliente existente FC LOGISTICA SA (no crear uno nuevo).
    expect(v.clienteRel?.nombre ?? v.cliente).toMatch(/FC/i);
  }
  expect(await db().viaje.count({ where: { destino: { contains: "rdoba", mode: "insensitive" } } })).toBe(previos + 3);
  expect(await db().cliente.count({ where: { nombre: { contains: "FC", mode: "insensitive" } } })).toBe(1);
  expect(erroresConsola).toEqual([]);
});
