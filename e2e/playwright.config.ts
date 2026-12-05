// E2E contra la app local (next dev) + Postgres local sembrado. Ver docs/QA.md.
//   npm run test:e2e              levanta DB + seed + login de prueba + next dev y corre todo
//   QA_REUSE=1 npm run test:e2e   reusa un `npm run dev:local` que ya esté corriendo
import { defineConfig, devices } from "@playwright/test";
import { APP_PORT } from "../scripts/dev-db/env.mjs";

const baseURL = `http://localhost:${APP_PORT}`;

export default defineConfig({
  testDir: ".",
  outputDir: "./.results",
  // Una sola DB compartida: los specs que escriben no deben pisarse.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { outputFolder: "./.report", open: "never" }]],
  use: {
    baseURL,
    locale: "es-AR",
    timezoneId: "America/Argentina/Buenos_Aires",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 860 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // Arranca limpio (DB recreada + seed) en cada corrida.
    command: "node scripts/dev-db/dev-local.mjs",
    cwd: "..",
    // /admin/login hoy entra en loop de redirect sin sesión (ver docs/QA.md); "/" es pública.
    url: `${baseURL}/`,
    // No reusar por defecto: en :3000 podría estar el next dev de OTRO worktree (otra DB).
    reuseExistingServer: !!process.env.QA_REUSE,
    timeout: 240_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
