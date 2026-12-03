// Login de DocUX (campos y botón de DevExtreme: el <input type=submit> real está oculto).
export async function login(page, usuario, clave) {
  await page.locator('input[type="text"]').first().fill(usuario);
  await page.locator('input[type="password"]').first().fill(clave);
  const boton = page.locator(".dx-button", { hasText: /iniciar sesi/i }).first();
  await Promise.all([
    page.waitForLoadState("networkidle").catch(() => {}),
    (await boton.count()) ? boton.click() : page.locator('input[type="password"]').press("Enter"),
  ]);
  await page.waitForTimeout(4000);
}
