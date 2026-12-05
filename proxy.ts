import { NextRequest, NextResponse } from "next/server";
import { appBaseUrl, hostDe, origenesPermitidos, origenPermitido } from "@/lib/app-url";

const ACCOUNTS_URL =
  process.env.ACCOUNTS_URL ?? "https://accounts.puntoindigo.com";

// Orígenes desde los que se aceptan POST/PUT/PATCH/DELETE a /api con cookies. SameSite=Lax no
// protege entre subdominios de puntoindigo.com, así que un XSS en otra app del ecosistema podría
// disparar mutaciones acá; el header Origin lo frena. Lista en lib/app-url.ts.
const ORIGENES_PERMITIDOS = origenesPermitidos();
// El callback de ia.puntoindigo.com/connect llega como form POST cross-site a propósito; lo protegen
// el state firmado y la verificación de la clave contra el gateway.
const SIN_CHEQUEO_ORIGEN = new Set(["/api/admin/ia/callback"]);

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api/")) {
    const metodo = req.method.toUpperCase();
    const muta = !["GET", "HEAD", "OPTIONS"].includes(metodo);
    const origin = req.headers.get("origin");
    if (muta && origin && !origenPermitido(origin, ORIGENES_PERMITIDOS) && !SIN_CHEQUEO_ORIGEN.has(pathname)) {
      return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
    }
    return NextResponse.next();
  }

  if (!pathname.startsWith("/admin")) return NextResponse.next();

  const isLoginPage = pathname === "/admin/login";
  const hasCookie = !!req.cookies.get("pi_session")?.value;

  if (!isLoginPage && !hasCookie) {
    const appUrl = appBaseUrl(hostDe(req.headers.get("host")), req.nextUrl.origin);
    const returnTo = `${appUrl}${pathname}`;
    return NextResponse.redirect(
      `${ACCOUNTS_URL}/login?redirect=${encodeURIComponent(returnTo)}`
    );
  }

  // No redirigimos desde /admin/login aunque haya cookie — dejar que el
  // server component verifique la sesión. /admin/login vive fuera del layout
  // protegido (app/(acceso)/admin/login) para no entrar en loop con una cookie inválida.
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*", "/api/:path*"] };
