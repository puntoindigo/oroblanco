import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dispositivoPorToken, tokenDispositivoDeHeader, viajeActivoDe } from "@/lib/dispositivos";
import { MIN_INTERVALO_PING_MS, puntoDeBody, registrarPingViaje } from "@/lib/gps-ping";
import { bateriaValida } from "@/lib/dispositivos-calculo";
import { TPR, dentroDeGeocerca } from "@/lib/geocercas";

/**
 * POST /api/dispositivos/ping — el celular de la flota (`Authorization: Bearer <token>`) manda
 * { lat, lng, accuracy?, bateria?, instalada? }. Guarda la última posición en el Dispositivo y, si el
 * camión/chofer asignado tiene un viaje en la calle, el punto en el recorrido del viaje con la misma
 * lógica que /api/gps/ping (geocerca TPR → EN_TPR). Ignora ráfagas de menos de 10 s.
 */
export async function POST(req: NextRequest) {
  const d = await dispositivoPorToken(tokenDispositivoDeHeader(req));
  if (!d) return NextResponse.json({ error: "Este celular no está dado de alta o fue dado de baja" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const punto = puntoDeBody(body);
  if (!punto) return NextResponse.json({ error: "Coordenadas inválidas" }, { status: 400 });
  const bateria = bateriaValida(body?.bateria);

  const ahora = new Date();
  // Freno atómico por celular (igual que /api/gps/ping por viaje).
  const { count } = await prisma.dispositivo.updateMany({
    where: {
      id: d.id,
      activo: true,
      OR: [{ ultimaVez: null }, { ultimaVez: { lt: new Date(ahora.getTime() - MIN_INTERVALO_PING_MS) } }],
    },
    data: {
      ultimaVez: ahora,
      ultimaLat: punto.lat,
      ultimaLng: punto.lng,
      ultimaPrecision: punto.precision,
      gpsPermiso: "concedido",
      ...(bateria != null ? { bateria } : {}),
      ...(typeof body?.instalada === "boolean" ? { instalada: body.instalada } : {}),
    },
  });
  const enTerminal = dentroDeGeocerca(punto, TPR);
  if (count === 0) return NextResponse.json({ ok: true, ignorado: true, enTerminal });

  const viaje = await viajeActivoDe(d, ahora);
  if (viaje) await registrarPingViaje(viaje, punto, ahora);
  return NextResponse.json({ ok: true, enTerminal, viajeId: viaje?.id ?? null });
}
