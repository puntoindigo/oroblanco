import { NextRequest, NextResponse } from "next/server";
import { appBaseUrl, hostDe } from "@/lib/app-url";
import { verificarEstado } from "@/lib/estado-firmado";
import { guardarSecreto } from "@/lib/config-secreto";
import { IA_SECRETO_DB, IA_SITE_ID, iaWhoami } from "@/lib/ia";

/**
 * POST /api/admin/ia/callback — ia.puntoindigo.com/connect devuelve la clave acá con un form POST.
 * Es cross-site, así que la cookie de sesión no viaja: la autorización la dan (1) el `state`
 * firmado que generamos al iniciar (lo inició un admin hace < 10 min) y (2) que la clave sea
 * válida para el sitio "oroblanco" según el propio gateway.
 */
export async function POST(req: NextRequest) {
  const base = appBaseUrl(hostDe(req.headers.get("host")), req.nextUrl.origin);
  const volver = (q: string) => NextResponse.redirect(`${base}/admin/integraciones?${q}`, 303);

  const form = await req.formData().catch(() => null);
  const key = String(form?.get("key") ?? "");
  const state = String(form?.get("state") ?? "");

  const estado = verificarEstado<{ email: string; proposito: string }>(state);
  if (!estado || estado.proposito !== "ia-connect") return volver("ia=estado-invalido");
  if (!key || key.length > 200) return volver("ia=sin-clave");

  const who = await iaWhoami(key);
  if (!who.ok || who.site !== IA_SITE_ID) return volver("ia=clave-rechazada");

  await guardarSecreto(IA_SECRETO_DB, key, { conectadoPor: estado.email, conectadoAt: new Date().toISOString() });
  return volver("ia=ok");
}
