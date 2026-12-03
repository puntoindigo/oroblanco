import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { asegurarTrackingToken } from "@/lib/tracking";

type Params = { params: Promise<{ viajeId: string }> };

/**
 * GET /api/gps/[viajeId]?desde=ISO — posición actual + recorrido del viaje (admin).
 * Devuelve también el link del chofer; si el viaje es viejo y no tenía token, lo genera.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { viajeId } = await params;
  const viaje = await prisma.viaje.findUnique({
    where: { id: viajeId },
    select: { id: true, estado: true, ubicacionLat: true, ubicacionLng: true, ubicacionAt: true },
  });
  if (!viaje) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const desde = new URL(req.url).searchParams.get("desde");
  const desdeDate = desde ? new Date(desde) : null;
  const puntos = await prisma.ubicacionChofer.findMany({
    where: { viajeId, ...(desdeDate && !isNaN(desdeDate.getTime()) && { timestamp: { gte: desdeDate } }) },
    select: { lat: true, lng: true, precision: true, timestamp: true },
    orderBy: { timestamp: "desc" },
    take: 2000,
  });

  const token = await asegurarTrackingToken(viajeId);
  // El link del chofer no necesita login: va siempre por el dominio propio de la empresa.
  const base = "https://www.transporteoroblanco.com";

  return NextResponse.json({
    actual: viaje.ubicacionLat != null && viaje.ubicacionLng != null
      ? { lat: viaje.ubicacionLat, lng: viaje.ubicacionLng, at: viaje.ubicacionAt }
      : null,
    recorrido: puntos.reverse(),
    linkChofer: token ? `${base}/chofer/${token}` : null,
  });
}
