import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getSession } from "@/lib/session";
import { aplicarSyncDocux, parsearPayload, ultimoSyncDocux } from "@/lib/docux";

/**
 * POST /api/tpr/docux — lo llama scripts/docux/sync.mjs desde la PC de la oficina con
 * `Authorization: Bearer $TPR_SYNC_SECRET` y { vehiculos: [{ patente, estado, detalle? }], completo }.
 * GET — último resumen (sesión del admin).
 */
function autorizado(req: NextRequest): boolean {
  const secreto = process.env.TPR_SYNC_SECRET;
  const m = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i);
  if (!secreto || secreto.length < 32 || !m) return false;
  const a = Buffer.from(m[1]);
  const b = Buffer.from(secreto);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const lista = parsearPayload(body);
  if (typeof lista === "string") return NextResponse.json({ error: lista }, { status: 400 });
  const resumen = await aplicarSyncDocux(lista, (body as { completo?: unknown }).completo === true);
  return NextResponse.json({ ok: true, cambios: resumen.cambios, sinAdmin: resumen.sinAdmin });
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json(await ultimoSyncDocux());
}
