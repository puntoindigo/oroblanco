import { randomBytes } from "crypto";
import type { NextRequest } from "next/server";
import { prisma } from "./prisma";

/** Estados en los que el link del chofer ya no sirve (el token "expira"). */
export const ESTADOS_TRACKING_CERRADO = ["FACTURADO", "COBRADO", "CANCELADO"] as const;

/** El link deja de servir N días después de la fecha del viaje (o de su alta si no tiene fecha). */
export const DIAS_VIGENCIA_TOKEN = 10;

/** Máximo de fotos (EIR + tickets) que un link de chofer puede subir por hora. */
export const MAX_SUBIDAS_CHOFER_POR_HORA = 15;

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
    select: {
      id: true, numero: true, estado: true, origen: true, destino: true, contenedorNum: true, ubicacionAt: true,
      fecha: true, createdAt: true, archivado: true,
    },
  });
  if (!viaje || viaje.archivado) return null;
  // Un presupuesto todavía no es un viaje: su link no sirve hasta que se confirma.
  if (viaje.estado === "PRESUPUESTO") return null;
  if ((ESTADOS_TRACKING_CERRADO as readonly string[]).includes(viaje.estado)) return null;
  const base = (viaje.fecha ?? viaje.createdAt).getTime();
  if (Date.now() - base > DIAS_VIGENCIA_TOKEN * 86_400_000) return null;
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

/** true si el link del chofer ya subió demasiadas fotos en la última hora (protege costo de IA y Blob). */
export async function choferExcedioSubidas(viajeId: string): Promise<boolean> {
  const desde = new Date(Date.now() - 3_600_000);
  const [eirs, pesadas] = await Promise.all([
    prisma.eIR.count({ where: { viajeId, origen: "chofer", createdAt: { gte: desde } } }),
    prisma.ticketPesada.count({ where: { viajeId, origen: "chofer", createdAt: { gte: desde } } }),
  ]);
  return eirs + pesadas >= MAX_SUBIDAS_CHOFER_POR_HORA;
}
