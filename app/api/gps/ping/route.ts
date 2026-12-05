import { NextRequest, NextResponse } from "next/server";
import { tokenDeHeader, viajePorToken } from "@/lib/tracking";
import { puntoDeBody, registrarPingViaje } from "@/lib/gps-ping";

/**
 * POST /api/gps/ping — el chofer manda { lat, lng, accuracy? } con `Authorization: Bearer <trackingToken>`.
 * Si el punto cae en la geocerca de TPR y el viaje está PENDIENTE/EN_CURSO, lo pasa a EN_TPR cuando
 * la llegada está confirmada: precisión < 150 m, o el ping anterior también estaba dentro.
 * Responde `{ ok, enTerminal }` para que la página del chofer lo muestre. Lógica en lib/gps-ping.ts.
 */
export async function POST(req: NextRequest) {
  const viaje = await viajePorToken(tokenDeHeader(req));
  if (!viaje) return NextResponse.json({ error: "Link de seguimiento inválido o vencido" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { lat?: unknown; lng?: unknown; accuracy?: unknown } | null;
  const punto = puntoDeBody(body);
  if (!punto) return NextResponse.json({ error: "Coordenadas inválidas" }, { status: 400 });

  const { ignorado, enTerminal } = await registrarPingViaje(viaje, punto);
  if (ignorado) return NextResponse.json({ ok: true, ignorado: true, enTerminal });
  return NextResponse.json({ ok: true, enTerminal });
}
