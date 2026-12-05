import { NextRequest, NextResponse } from "next/server";
import { dispositivoPorToken, rotarToken } from "@/lib/dispositivos";
import { COOKIE_DISPOSITIVO } from "@/lib/dispositivos-calculo";
import { ponerCookieDispositivo } from "@/lib/dispositivos-cookie";

/**
 * POST /celular/recuperar — si el celular perdió el token del localStorage pero conserva la cookie
 * httpOnly (path /celular), le da un token nuevo (el de la cookie deja de servir). Solo mismo origen.
 */
export async function POST(req: NextRequest) {
  let hostOrigen = "";
  try {
    hostOrigen = new URL(req.headers.get("origin") ?? "").host;
  } catch {
    /* sin Origin o "null" */
  }
  if (!hostOrigen || hostOrigen.toLowerCase() !== (req.headers.get("host") ?? "").toLowerCase()) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
  }
  const viejo = req.cookies.get(COOKIE_DISPOSITIVO)?.value ?? null;
  const d = await dispositivoPorToken(viejo);
  const token = d && viejo ? await rotarToken(d.id, viejo) : null;
  if (!token) return NextResponse.json({ error: "Sin alta" }, { status: 401 });
  const res = NextResponse.json({ token });
  ponerCookieDispositivo(res, token);
  return res;
}
