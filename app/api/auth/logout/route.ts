import { NextRequest, NextResponse } from "next/server";
import { appBaseUrl, esDominioPropio, hostDe } from "@/lib/app-url";

export function GET(req: NextRequest) {
  const accountsUrl = process.env.ACCOUNTS_URL ?? "https://accounts.puntoindigo.com";
  const host = hostDe(req.headers.get("host"));
  const appUrl = appBaseUrl(host, req.nextUrl.origin);

  // Redirigir a accounts para cerrar la sesión del ecosistema completo
  const response = NextResponse.redirect(
    `${accountsUrl}/api/auth/logout?next=${encodeURIComponent(appUrl + "/admin/login")}`
  );

  // Limpiar la cookie local para cortar cualquier loop de redirección:
  // en el dominio propio es una cookie del host; en *.puntoindigo.com, la del ecosistema.
  response.cookies.set("pi_session", "", {
    ...(esDominioPropio(host) ? {} : { domain: ".puntoindigo.com" }),
    path: "/",
    maxAge: 0,
    httpOnly: true,
    secure: true,
    sameSite: "lax",
  });

  return response;
}
