// Registro de un punto GPS en un viaje: recorrido (UbicacionChofer), última posición del viaje y
// llegada a la terminal TPR (pasa a EN_TPR). Lo usan /api/gps/ping (link del chofer) y
// /api/dispositivos/ping (celular de la flota). Extraído de /api/gps/ping sin cambiar comportamiento.
import { prisma } from "./prisma";
import { PRECISION_CONFIABLE_M, TPR, dentroDeGeocerca } from "./geocercas";

export const MIN_INTERVALO_PING_MS = 10_000; // el celular manda cada ~30 s; ignoramos ráfagas

/** Estados desde los que la llegada a la terminal pasa el viaje a EN_TPR (nunca retrocede otros). */
export const ESTADOS_PREVIOS_TPR = ["PENDIENTE", "EN_CURSO"] as const;

export type PuntoGps = { lat: number; lng: number; precision: number | null };

/** Lee { lat, lng, accuracy? } de un body. null si las coordenadas no sirven. */
export function puntoDeBody(body: { lat?: unknown; lng?: unknown; accuracy?: unknown } | null): PuntoGps | null {
  const lat = Number(body?.lat);
  const lng = Number(body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const acc = Number(body?.accuracy);
  const precision = Number.isFinite(acc) && acc >= 0 && acc < 100_000 ? acc : null;
  return { lat, lng, precision };
}

/**
 * Si el punto cae en la geocerca de TPR y el viaje está PENDIENTE/EN_CURSO, lo pasa a EN_TPR cuando
 * la llegada está confirmada: precisión < 150 m, o el ping anterior también estaba dentro.
 * Devuelve `ignorado` si llegó antes de MIN_INTERVALO_PING_MS desde el último punto del viaje.
 */
export async function registrarPingViaje(
  viaje: { id: string; estado: string },
  { lat, lng, precision }: PuntoGps,
  ahora = new Date()
): Promise<{ ignorado: boolean; enTerminal: boolean }> {
  const enTerminal = dentroDeGeocerca({ lat, lng }, TPR);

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
      OR: [{ ubicacionAt: null }, { ubicacionAt: { lt: new Date(ahora.getTime() - MIN_INTERVALO_PING_MS) } }],
    },
    data: { ubicacionLat: lat, ubicacionLng: lng, ubicacionAt: ahora },
  });
  if (count === 0) return { ignorado: true, enTerminal };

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
  return { ignorado: false, enTerminal };
}
