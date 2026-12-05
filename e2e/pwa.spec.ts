// PWA instalable: manifest, íconos y metadata de iPhone (app/manifest.ts, app/apple-icon.png).
import { expect, test } from "./fixtures";

test("manifest con start_url /admin, standalone e íconos 192/512 + maskable", async ({ page, request }) => {
  await page.goto("/admin");
  const href = await page.locator("link[rel='manifest']").getAttribute("href");
  expect(href).toBeTruthy();
  const r = await request.get(href!);
  expect(r.ok()).toBe(true);
  const m = await r.json();
  expect(m).toMatchObject({ name: "Oro Blanco", start_url: "/admin", display: "standalone", theme_color: "#0F1A2E" });
  const tamaños = (proposito: string) =>
    m.icons.filter((i: { purpose?: string }) => (i.purpose ?? "any") === proposito).map((i: { sizes: string }) => i.sizes);
  expect(tamaños("any")).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(tamaños("maskable")).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const i of m.icons) {
    const ic = await request.get(i.src);
    expect(ic.status(), i.src).toBe(200);
    expect(ic.headers()["content-type"]).toContain("image/png");
  }

  const apple = await page.locator("link[rel='apple-touch-icon']").getAttribute("href");
  expect((await request.get(apple!)).status()).toBe(200);
  await expect(page.locator("meta[name='apple-mobile-web-app-title']")).toHaveAttribute("content", "Oro Blanco");
  await expect(page.locator("meta[name='theme-color']")).toHaveAttribute("content", "#0F1A2E");
});
