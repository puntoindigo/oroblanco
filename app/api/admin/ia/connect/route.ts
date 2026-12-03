import { NextRequest, NextResponse } from "next/server";
import { appBaseUrl, hostDe } from "@/lib/app-url";
import { getSession } from "@/lib/session";
import { crearEstado } from "@/lib/estado-firmado";
import { IA_BASE_URL, IA_SITE_ID } from "@/lib/ia";

/** GET /api/admin/ia/connect — arranca la conexión con el gateway IA (botón de /admin/integraciones). */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const base = appBaseUrl(hostDe(req.headers.get("host")), req.nextUrl.origin);
  const url = new URL(`${IA_BASE_URL}/connect`);
  url.searchParams.set("site", IA_SITE_ID);
  url.searchParams.set("return_to", `${base}/api/admin/ia/callback`);
  url.searchParams.set("state", crearEstado({ email: session.email, proposito: "ia-connect" }));
  return NextResponse.redirect(url);
}
