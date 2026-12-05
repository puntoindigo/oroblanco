// `npm run dev:local`: Postgres local (sin Docker) + schema + seed + login de prueba + `next dev`.
// Flags: --keep  conserva los datos de la corrida anterior (si no, arranca limpio y re-siembra).
//        --no-next  solo DB + login de prueba (para correr `next build`/`next start` aparte).
// Variables: QA_PORT (3000), QA_PG_PORT (54329), QA_ACCOUNTS_PORT (3999). Ver docs/QA.md.
import { spawn } from "node:child_process";
import { alApagar, up } from "./db.mjs";
import { ACCOUNTS_PORT, ADMIN_EMAIL, APP_PORT, appEnv, DATABASE_URL, ROOT } from "./env.mjs";
import { startFakeAccounts } from "./fake-accounts.mjs";

const flags = new Set(process.argv.slice(2));
const pg = await up({ keep: flags.has("--keep") });
const accounts = await startFakeAccounts();

let next = null;
if (!flags.has("--no-next")) {
  next = spawn("npx", ["next", "dev", "--port", String(APP_PORT)], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...appEnv() },
  });
  next.on("exit", async (code) => {
    accounts.close();
    await pg.stop();
    process.exit(code ?? 0);
  });
}

console.log(`
[dev-local] DB:        ${DATABASE_URL}
[dev-local] Login:     http://localhost:${ACCOUNTS_PORT}/login  (usuario ${ADMIN_EMAIL})
[dev-local] App:       http://localhost:${APP_PORT}/admin
[dev-local] Ctrl-C apaga todo.
`);

alApagar(async () => {
  if (next && next.exitCode === null) next.kill("SIGTERM");
  accounts.close();
  await pg.stop();
});
if (!next) setInterval(() => {}, 1 << 30);
