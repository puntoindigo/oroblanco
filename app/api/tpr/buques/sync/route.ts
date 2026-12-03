import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { fetchEscalasTPR } from "@/lib/tpr";

export const maxDuration = 60;

function esCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const a = Buffer.from(req.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Scrapea TPR Online (público) y hace upsert de las escalas por número de escala.
 * Auth: sesión admin o `Authorization: Bearer $CRON_SECRET` (para un schedule/cron).
 */
async function sync(req: NextRequest) {
  if (!esCron(req) && !(await getSession())) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  let escalas;
  try {
    escalas = await fetchEscalasTPR();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[tpr/sync]", msg);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
  await prisma.$transaction(
    escalas.map(({ escala, ...data }) =>
      prisma.buqueTPR.upsert({ where: { escala }, create: { escala, ...data }, update: data })
    )
  );
  return NextResponse.json({ ok: true, sincronizadas: escalas.length });
}

export const POST = sync;
export const GET = sync;
