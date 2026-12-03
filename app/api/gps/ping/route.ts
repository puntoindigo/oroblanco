import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { tokenDeHeader, viajePorToken } from "@/lib/tracking";
import { PRECISION_CONFIABLE_M, TPR, dentroDeGeocerca } from "@/lib/geocercas";

const MIN_INTERVALO_MS = 10_000; // el celular manda cada ~30 s; ignoramos ráfagas

/** Estados desde los que la llegada a la terminal pasa el viaje a EN_TPR (nunca retrocede otros). */
const ESTADOS_PREVIOS_TPR = ["PENDIENTE", "EN_CURSO"] as const;

/**
 * POST /api/gps/ping — el chofer manda { lat, lng, accuracy? } con `Authorization: Bearer <trackingToken>`.
 * Si el punto cae en la geocerca de TPR y el viaje está PENDIENTE/EN_CURSO, lo pasa a EN_TPR cuando
 * la llegada está confirmada: precisión < 150 m, o el ping anterior también estaba dentro.
 * Responde `{ ok, enTerminal }` para que la página del chofer lo muestre.
 */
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

  const enTerminal = dentroDeGeocerca({ lat, lng }, TPR);

  const ahora = new Date();

  // Confirmación anti falso positivo: precisión buena, o el ping anterior también estaba dentro.
  const puedeLlegar = enTerminal && (ESTADOS_PREVIOS_TPR as readonly string[]).includes(viaje.estado);
  let llegadaConfirmada = false;
  if (puedeLlegar) {
    if (precision !== null && precision < PRECISION_CONFIABLE_M) {
      llegadaConfirmada = true;
    } else {
      const anterior = await prisma.ubicacionChofer.findFirst({
        where: { viajeId: viaje.id },
        orderBy: { timestamp: "desc" },
        select: { lat: true, lng: true },
      });
      llegadaConfirmada = !!anterior && dentroDeGeocerca(anterior, TPR);
    }
  }

  // Freno atómico: solo uno de varios pings simultáneos gana el lugar (chequeo y escritura juntos).
  const { count } = await prisma.viaje.updateMany({
    where: {
      id: viaje.id,
      OR: [{ ubicacionAt: null }, { ubicacionAt: { lt: new Date(ahora.getTime() - MIN_INTERVALO_MS) } }],
    },
    data: { ubicacionLat: lat, ubicacionLng: lng, ubicacionAt: ahora },
  });
  if (count === 0) return NextResponse.json({ ok: true, ignorado: true, enTerminal });

  await prisma.$transaction([
    prisma.ubicacionChofer.create({ data: { viajeId: viaje.id, lat, lng, precision, timestamp: ahora } }),
    // updateMany con filtro de estado: atómico y nunca retrocede (EIR_RECIBIDO/FACTURADO/… quedan igual).
    ...(llegadaConfirmada
      ? [
          prisma.viaje.updateMany({
            where: { id: viaje.id, estado: { in: [...ESTADOS_PREVIOS_TPR] } },
            data: { estado: "EN_TPR" },
          }),
        ]
      : []),
  ]);
  return NextResponse.json({ ok: true, enTerminal });
}
