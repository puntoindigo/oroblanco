// Alta de viaje rápido (stream "voz", /admin/viajes/rapido).
// Los locators son a propósito tolerantes (rol + texto); si la UI final usa otros textos, ajustar acá.
import { db } from "./db";
import type { Page } from "@playwright/test";
import { cargar, expect, test } from "./fixtures";

const RUTA = "/admin/viajes/rapido";
const TEXTO = "3 Fc de Flete a Córdoba 1.400.000 cada viaje";

test("pegar el mensaje de WhatsApp crea 3 viajes a Córdoba de $1.400.000", async ({ page, erroresConsola }) => {
  const antes = new Date();
  const previos = await db().viaje.count({ where: { destino: { contains: "rdoba", mode: "insensitive" } } });

  await cargar(page, RUTA);
  await page.getByLabel("Pedido de viaje").fill(TEXTO);
  await page.getByRole("button", { name: "Interpretar" }).click();

  // Vista previa: cantidad, destino y precio reconocidos (en local no hay IA: usa el lector básico).
  await expect(page.getByText("×3")).toBeVisible();
  await expect(page.getByRole("button", { name: /Destino\s*C[oó]rdoba/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Precio\s*\$\s*1\.400\.000/i })).toBeVisible();

  // "Fc" (2 letras) el lector básico no lo vincula solo a propósito: se elige el cliente existente del chip.
  const chipCliente = page.getByRole("button", { name: /^Cliente/i });
  if (await chipCliente.getByText("Falta").count()) {
    await chipCliente.click();
    await page.getByLabel("Buscar cliente").fill("Fc");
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

// ── Micrófono ────────────────────────────────────────────────────────────────
// Chromium headless no tiene reconocedor real: se reemplaza por uno falso para probar los estados.
type ModoMic = "denegado" | "ok";
async function microfonoFalso(page: Page, modo: ModoMic) {
  await page.addInitScript((modo: ModoMic) => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(navigator, "permissions", {
      configurable: true,
      value: { query: async () => ({ state: "prompt" }) },
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          if (modo === "denegado") throw new DOMException("denegado", "NotAllowedError");
          return { getTracks: () => [{ stop() {} }] };
        },
      },
    });
    class Falso {
      lang = "";
      interimResults = false;
      continuous = false;
      onstart: (() => void) | null = null;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      private vivo = false;
      start() {
        this.vivo = true;
        setTimeout(() => {
          if (!this.vivo) return;
          this.onstart?.();
          this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "tres viajes" }], { isFinal: false })] });
        }, 50);
      }
      stop() {
        if (!this.vivo) return;
        this.vivo = false;
        this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "tres viajes" }], { isFinal: true })] });
        this.onend?.();
      }
      abort() {
        if (!this.vivo) return;
        this.vivo = false;
        this.onend?.();
      }
    }
    w.webkitSpeechRecognition = Falso;
    w.SpeechRecognition = Falso;
  }, modo);
}

test("micrófono bloqueado: no dice «te escucho» y explica cómo habilitarlo", async ({ page }) => {
  await microfonoFalso(page, "denegado");
  await cargar(page, RUTA);
  await page.getByRole("button", { name: "Dictar el viaje" }).click();
  const aviso = page.getByRole("alert").filter({ hasText: "El micrófono está bloqueado" });
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText(/Micrófono → Permitir/);
  await expect(page.getByText(/Te escucho/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Detener" })).toHaveCount(0);
});

test("micrófono: Cancelar descarta lo dictado y Detener lo usa", async ({ page }) => {
  await microfonoFalso(page, "ok");
  await cargar(page, RUTA);
  const pedido = page.getByLabel("Pedido de viaje");

  await page.getByRole("button", { name: "Dictar el viaje" }).click();
  await expect(page.getByText("tres viajes").first()).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("button", { name: "Detener" })).toHaveCount(0);
  await expect(pedido).toHaveValue("");

  // Tocar de nuevo el micrófono lo apaga: el botón pasa a "Apagar el micrófono".
  await page.getByRole("button", { name: "Dictar el viaje" }).click();
  await expect(page.getByRole("button", { name: "Apagar el micrófono" })).toBeVisible();
  await page.getByRole("button", { name: "Detener" }).click();
  await expect(page.getByRole("button", { name: "Detener" })).toHaveCount(0);
  // Lo dictado queda y se manda a interpretar solo.
  await expect(page.getByText("tres viajes").first()).toBeVisible();
});
