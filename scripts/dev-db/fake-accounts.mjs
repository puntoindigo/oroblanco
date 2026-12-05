// "accounts" de mentira para desarrollo local: reemplaza el login de accounts.puntoindigo.com.
// GET /login?redirect=URL         → pantalla con botón "Entrar como admin de prueba"
// GET /login/ok?redirect=URL      → setea la cookie pi_session (firmada con el secreto LOCAL) y vuelve
// GET /api/auth/logout?next=URL   → borra la cookie y vuelve
// Las cookies no distinguen puerto, así que la cookie que pone localhost:3999 la ve localhost:3000.
import http from "node:http";
import { ACCOUNTS_PORT, ADMIN_EMAIL, APP_PORT, sessionCookie } from "./env.mjs";

const appUrl = `http://localhost:${APP_PORT}`;
// Solo redirige a la app local (no es un open redirect).
const destino = (u, def) => {
  try {
    const x = new URL(u);
    return ["localhost", "127.0.0.1"].includes(x.hostname) ? x.toString() : def;
  } catch {
    return def;
  }
};

export function startFakeAccounts(port = ACCOUNTS_PORT) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    if (url.pathname === "/login") {
      const r = destino(url.searchParams.get("redirect"), `${appUrl}/admin`);
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><meta name=viewport content="width=device-width"><title>Login de prueba</title>
<body style="font-family:system-ui;background:#0F1A2E;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0">
<div style="text-align:center;padding:16px"><p>Login LOCAL de prueba (no es accounts.puntoindigo.com)</p>
<a id="entrar" href="/login/ok?redirect=${encodeURIComponent(r)}" style="display:inline-block;background:#C9A84C;color:#0F1A2E;padding:12px 20px;border-radius:8px;font-weight:600;text-decoration:none">Entrar como ${ADMIN_EMAIL}</a></div>`);
      return;
    }
    if (url.pathname === "/login/ok") {
      const r = destino(url.searchParams.get("redirect"), `${appUrl}/admin`);
      res.writeHead(302, {
        "set-cookie": `pi_session=${sessionCookie()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 86400}`,
        location: r,
      });
      res.end();
      return;
    }
    if (url.pathname === "/api/auth/logout") {
      const r = destino(url.searchParams.get("next"), `${appUrl}/admin/login`);
      res.writeHead(302, { "set-cookie": "pi_session=; Path=/; Max-Age=0", location: r });
      res.end();
      return;
    }
    res.writeHead(404).end("not found");
  });
  return new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(port, () => ok(server));
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await startFakeAccounts();
  console.log(`[fake-accounts] http://localhost:${ACCOUNTS_PORT}/login`);
}
