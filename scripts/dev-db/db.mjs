// Postgres local SIN Docker (binarios de `embedded-postgres`), con el schema de Prisma aplicado y datos
// de prueba. Uso:
//   node scripts/dev-db/db.mjs up        levanta la DB limpia + schema + seed y queda corriendo (Ctrl-C la apaga)
//   node scripts/dev-db/db.mjs up --keep  igual pero conserva los datos de la corrida anterior
//   node scripts/dev-db/db.mjs url       imprime la DATABASE_URL local
// Ver también scripts/dev-db/dev-local.mjs (DB + login de prueba + next dev).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { appEnv, assertLocal, DATA_DIR, DATABASE_URL, PG_DB, PG_PASSWORD, PG_PORT, PG_USER, ROOT } from "./env.mjs";

const log = (...a) => console.log("[dev-db]", ...a);

/** Arranca el cluster (lo inicializa la primera vez). Devuelve la instancia para poder pararla. */
export async function startPg() {
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: PG_USER,
    password: PG_PASSWORD,
    port: PG_PORT,
    persistent: true,
    onLog: () => {},
    onError: (m) => {
      const s = String(m);
      if (/ERROR|FATAL|PANIC/.test(s) && !/does not exist|already exists/.test(s)) console.error("[postgres]", s.trim());
    },
  });
  if (!fs.existsSync(path.join(DATA_DIR, "PG_VERSION"))) {
    log(`inicializando cluster en ${path.relative(ROOT, DATA_DIR)}`);
    fs.mkdirSync(path.dirname(DATA_DIR), { recursive: true });
    await pg.initialise();
  }
  // Un postmaster.pid huérfano (corrida anterior matada con kill -9) impide arrancar.
  const pid = path.join(DATA_DIR, "postmaster.pid");
  if (fs.existsSync(pid)) {
    const n = Number(fs.readFileSync(pid, "utf8").split("\n")[0]);
    let vivo = false;
    try {
      process.kill(n, 0);
      vivo = true;
    } catch {}
    if (vivo) throw new Error(`dev-db: ya hay un Postgres corriendo sobre ${DATA_DIR} (pid ${n}). Pará la otra corrida o usá QA_PG_DIR/QA_PG_PORT distintos.`);
    fs.rmSync(pid);
  }
  await pg.start();
  log(`postgres escuchando en 127.0.0.1:${PG_PORT}`);
  return pg;
}

/** Deja la base `PG_DB` vacía (drop + create). */
export async function recrearDb(pg) {
  const c = pg.getPgClient("postgres", "127.0.0.1");
  await c.connect();
  await c.query(`DROP DATABASE IF EXISTS "${PG_DB}" WITH (FORCE)`);
  await c.query(`CREATE DATABASE "${PG_DB}"`);
  await c.end();
  log(`base ${PG_DB} recreada`);
}

export async function asegurarDb(pg) {
  const c = pg.getPgClient("postgres", "127.0.0.1");
  await c.connect();
  const r = await c.query("SELECT 1 FROM pg_database WHERE datname = $1", [PG_DB]);
  if (!r.rowCount) await c.query(`CREATE DATABASE "${PG_DB}"`);
  await c.end();
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...appEnv() } });
  if (r.status !== 0) throw new Error(`dev-db: falló ${cmd} ${args.join(" ")}`);
}

/** `prisma db push` contra la DB LOCAL (nunca otra: assertLocal) + seed de prueba. */
export function schemaYSeed() {
  assertLocal(appEnv().POSTGRES_PRISMA_URL);
  assertLocal(appEnv().DATABASE_URL_UNPOOLED);
  log("aplicando schema (prisma db push)…");
  run("npx", ["prisma", "db", "push", "--skip-generate", "--accept-data-loss"]);
  log("sembrando datos de prueba…");
  run("node", [path.join("scripts", "dev-db", "seed.mjs")]);
}

/** Levanta todo; `keep` conserva los datos. */
export async function up({ keep = false } = {}) {
  const pg = await startPg();
  if (keep) await asegurarDb(pg);
  else await recrearDb(pg);
  schemaYSeed();
  return pg;
}

export function alApagar(fn) {
  let hecho = false;
  const f = async () => {
    if (hecho) return;
    hecho = true;
    try {
      await fn();
    } finally {
      process.exit(0);
    }
  };
  process.on("SIGINT", f);
  process.on("SIGTERM", f);
  process.on("SIGHUP", f);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd = "up", ...flags] = process.argv.slice(2);
  if (cmd === "url") {
    console.log(DATABASE_URL);
  } else if (cmd === "up") {
    const pg = await up({ keep: flags.includes("--keep") });
    log(`listo: DATABASE_URL=${DATABASE_URL}`);
    log("Ctrl-C para apagar.");
    alApagar(() => pg.stop());
    setInterval(() => {}, 1 << 30);
  } else {
    console.error("uso: node scripts/dev-db/db.mjs [up [--keep] | url]");
    process.exit(1);
  }
}
