// `npm run check`: prisma generate + tsc + eslint + tests unitarios (scripts/test-*.mts) + e2e contra la
// DB local. Corre todo aunque algo falle y al final muestra un resumen. Sale con 1 si algo falló.
// Flags: --no-e2e (sin Playwright), --unit (solo tests unitarios).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { appEnv, ROOT } from "./env.mjs";

const flags = new Set(process.argv.slice(2));
// Siempre contra la DB local de QA (nunca un DATABASE_URL heredado del shell).
const env = { ...process.env, ...appEnv() };

const pasos = [];
function paso(nombre, cmd, args) {
  console.log(`\n━━ ${nombre}: ${cmd} ${args.join(" ")}`);
  const t = Date.now();
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", env });
  pasos.push({ nombre, ok: r.status === 0, seg: Math.round((Date.now() - t) / 1000) });
}

const unitarios = fs
  .readdirSync(path.join(ROOT, "scripts"))
  .filter((f) => /^test-.*\.mts$/.test(f))
  .sort();

if (!flags.has("--unit")) {
  paso("prisma generate", "npx", ["prisma", "generate"]);
  paso("tsc", "npx", ["tsc", "--noEmit"]);
  paso("eslint", "npx", ["eslint", "."]);
}
for (const f of unitarios) paso(`unit ${f}`, "npx", ["tsx", path.join("scripts", f)]);
if (!flags.has("--no-e2e") && !flags.has("--unit")) paso("e2e", "npx", ["playwright", "test", "-c", "e2e"]);

console.log("\n━━ Resumen");
for (const p of pasos) console.log(`${p.ok ? "  ok  " : " FALLA"}  ${p.nombre} (${p.seg}s)`);
const fallas = pasos.filter((p) => !p.ok).length;
console.log(fallas ? `\n${fallas} paso(s) fallaron` : "\nTodo ok");
process.exit(fallas ? 1 : 0);
