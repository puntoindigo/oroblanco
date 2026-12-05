import type { NextResponse } from "next/server";
import { COOKIE_DISPOSITIVO, COOKIE_DISPOSITIVO_MAX_AGE, COOKIE_DISPOSITIVO_PATH } from "./dispositivos-calculo";

/** Guarda el token del celular en una cookie httpOnly que solo viaja a /celular (respaldo del localStorage). */
export function ponerCookieDispositivo(res: NextResponse, token: string) {
  res.cookies.set(COOKIE_DISPOSITIVO, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: COOKIE_DISPOSITIVO_PATH,
    maxAge: COOKIE_DISPOSITIVO_MAX_AGE,
  });
}
