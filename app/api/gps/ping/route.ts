import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { tokenDeHeader, viajePorToken } from "@/lib/tracking";

const MIN_INTERVALO_MS = 10_000; // el celular manda cada ~30 s; ignoramos ráfagas

/** POST /api/gps/ping — el chofer manda { lat, lng, accuracy? } con `Authorization: Bearer <trackingToken>`. */
export async function POST(req: NextRequest) {
  const viaje = await viajePorToken(tokenDeHeader(req));
  if (!viaje) return NextResponse.json({ error: "Link de seguimiento inválido o vencido" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { lat?: unknown; lng?: unknown; accuracy?: unknown } | null;
  const lat = Number(body?.lat);
  const lng = Number(body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "Coordenadas inválidas" }, { status: 400 });
  }
  const acc = Number(body?.accuracy);
  const precision = Number.isFinite(acc) && acc >= 0 && acc < 100_000 ? acc : null;

  const ahora = new Date();
  if (viaje.ubicacionAt && ahora.getTime() - viaje.ubicacionAt.getTime() < MIN_INTERVALO_MS) {
    return NextResponse.json({ ok: true, ignorado: true });
  }

  await prisma.$transaction([
    prisma.ubicacionChofer.create({ data: { viajeId: viaje.id, lat, lng, precision, timestamp: ahora } }),
    prisma.viaje.update({ where: { id: viaje.id }, data: { ubicacionLat: lat, ubicacionLng: lng, ubicacionAt: ahora } }),
  ]);
  return NextResponse.json({ ok: true });
}
