import { randomBytes } from "crypto";
import type { NextRequest } from "next/server";
import { prisma } from "./prisma";

/** Estados en los que el link del chofer ya no sirve (el token "expira"). */
export const ESTADOS_TRACKING_CERRADO = ["FACTURADO", "COBRADO", "CANCELADO"] as const;

/** Estados desde los que pasar a EIR_RECIBIDO cuando se liga un EIR al viaje. */
export const ESTADOS_PREVIOS_EIR = ["PENDIENTE", "EN_CURSO", "EN_TPR"] as const;

export function nuevoTrackingToken(): string {
  return randomBytes(24).toString("base64url");
}

function tokenValido(token: string): boolean {
  return /^[A-Za-z0-9_-]{32}$/.test(token);
}

export function tokenDeHeader(req: NextRequest): string | null {
  const auth = req.headers.get("authorization") ?? "";
  const m = auth.match(/^Bearer\s+(\S+)$/i);
  return m && tokenValido(m[1]) ? m[1] : null;
}

/** Devuelve el viaje activo asociado al token, o null si no existe o ya está cerrado. */
export async function viajePorToken(token: string | null) {
  if (!token || !tokenValido(token)) return null;
  const viaje = await prisma.viaje.findUnique({
    where: { trackingToken: token },
    select: { id: true, estado: true, origen: true, destino: true, contenedorNum: true, ubicacionAt: true },
  });
  if (!viaje) return null;
  if ((ESTADOS_TRACKING_CERRADO as readonly string[]).includes(viaje.estado)) return null;
  return viaje;
}

/** Garantiza que el viaje tenga token (los viajes viejos no lo tienen) y lo devuelve. */
export async function asegurarTrackingToken(viajeId: string): Promise<string | null> {
  const v = await prisma.viaje.findUnique({ where: { id: viajeId }, select: { trackingToken: true } });
  if (!v) return null;
  if (v.trackingToken) return v.trackingToken;
  const token = nuevoTrackingToken();
  await prisma.viaje.update({ where: { id: viajeId }, data: { trackingToken: token } });
  return token;
}

/** Pasa el viaje a EIR_RECIBIDO solo si viene de un estado operativo (nunca retrocede FACTURADO/COBRADO). */
export async function marcarEirRecibido(viajeId: string) {
  await prisma.viaje.updateMany({
    where: { id: viajeId, estado: { in: [...ESTADOS_PREVIOS_EIR] } },
    data: { estado: "EIR_RECIBIDO" },
  });
}
