// Celulares de la flota (server): alta con código de un solo uso, autenticación por token y viaje
// activo del camión/chofer asignado. Reglas puras en lib/dispositivos-calculo.ts.
import type { NextRequest } from "next/server";
import { prisma } from "./prisma";
import { DIAS_VIGENCIA_TOKEN, asegurarTrackingToken } from "./tracking";
import {
  VENCE_ALTA_MS,
  generarCodigo,
  hashSecreto,
  normalizarCodigo,
  nuevoTokenDispositivo,
  tokenDispositivoValido,
} from "./dispositivos-calculo";

/** Viajes "en la calle" a los que un celular manda ubicación (mismo criterio que el Inicio). */
const ESTADOS_VIAJE_ACTIVO = ["EN_TPR", "EN_CURSO", "PENDIENTE"] as const;

/** Genera un código de alta nuevo para el celular (pisa el anterior pendiente). Devuelve el código en claro. */
export async function nuevoCodigoAlta(dispositivoId: string, ahora = new Date()) {
  const codigo = generarCodigo();
  const vence = new Date(ahora.getTime() + VENCE_ALTA_MS);
  await prisma.dispositivo.update({
    where: { id: dispositivoId },
    data: { altaCodigoHash: hashSecreto(normalizarCodigo(codigo)!), altaVence: vence },
  });
  return { codigo, vence };
}

/** Datos públicos de un código todavía canjeable (para la página de alta), o null. No lo consume. */
export async function altaPorCodigo(raw: unknown, ahora = new Date()) {
  const c = normalizarCodigo(raw);
  if (!c) return null;
  const d = await prisma.dispositivo.findUnique({
    where: { altaCodigoHash: hashSecreto(c) },
    select: {
      id: true, nombre: true, activo: true, altaVence: true,
      vehiculo: { select: { patente: true } },
      empleado: { select: { nombre: true, apellido: true } },
    },
  });
  if (!d || !d.activo || !d.altaVence || d.altaVence.getTime() <= ahora.getTime()) return null;
  return d;
}

/**
 * Canjea un código de alta por un token de celular. Atómico: de varios canjes simultáneos del mismo
 * código gana uno solo (el código se borra en la misma escritura). El token anterior del celular,
 * si tenía, deja de servir. Devuelve el token en claro (única vez que existe fuera del celular).
 */
export async function canjearCodigo(
  raw: unknown,
  extra: { plataforma?: string | null; instalada?: boolean; gpsPermiso?: string | null },
  ahora = new Date()
): Promise<{ token: string; dispositivoId: string } | null> {
  const c = normalizarCodigo(raw);
  if (!c) return null;
  const codigoHash = hashSecreto(c);
  const token = nuevoTokenDispositivo();
  const { count } = await prisma.dispositivo.updateMany({
    where: { altaCodigoHash: codigoHash, activo: true, altaVence: { gt: ahora } },
    data: {
      altaCodigoHash: null,
      altaVence: null,
      altaUsadaAt: ahora,
      tokenHash: hashSecreto(token),
      ...(extra.plataforma ? { plataforma: extra.plataforma } : {}),
      ...(extra.instalada != null ? { instalada: extra.instalada } : {}),
      ...(extra.gpsPermiso ? { gpsPermiso: extra.gpsPermiso } : {}),
    },
  });
  if (count !== 1) return null;
  const d = await prisma.dispositivo.findUnique({ where: { tokenHash: hashSecreto(token) }, select: { id: true } });
  return d ? { token, dispositivoId: d.id } : null;
}

/** Token del celular desde `Authorization: Bearer <token>`. */
export function tokenDispositivoDeHeader(req: NextRequest): string | null {
  const m = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i);
  return m && tokenDispositivoValido(m[1]) ? m[1] : null;
}

/** Celular activo dueño del token, o null (token inválido, revocado o dado de baja). */
export async function dispositivoPorToken(token: string | null) {
  if (!tokenDispositivoValido(token)) return null;
  const d = await prisma.dispositivo.findUnique({
    where: { tokenHash: hashSecreto(token) },
    select: {
      id: true, nombre: true, activo: true, vehiculoId: true, empleadoId: true,
      vehiculo: { select: { patente: true } },
      empleado: { select: { nombre: true, apellido: true } },
    },
  });
  return d?.activo ? d : null;
}

/** Cambia el token del celular (recuperación desde la cookie). Devuelve el nuevo en claro. */
export async function rotarToken(dispositivoId: string, tokenViejo: string): Promise<string | null> {
  const token = nuevoTokenDispositivo();
  const { count } = await prisma.dispositivo.updateMany({
    where: { id: dispositivoId, tokenHash: hashSecreto(tokenViejo), activo: true },
    data: { tokenHash: hashSecreto(token) },
  });
  return count === 1 ? token : null;
}

/**
 * Viaje en la calle del camión o chofer asignado al celular: primero EN_TPR, después EN_CURSO, después
 * PENDIENTE (de hoy o sin fecha). Ignora viajes viejos (misma vigencia que el link del chofer).
 */
export async function viajeActivoDe(d: { vehiculoId: string | null; empleadoId: string | null }, ahora = new Date()) {
  const quien = [
    ...(d.vehiculoId ? [{ vehiculoId: d.vehiculoId }] : []),
    ...(d.empleadoId ? [{ empleadoId: d.empleadoId }] : []),
  ];
  if (!quien.length) return null;
  const finDeHoy = new Date(ahora.getTime() + 24 * 3600_000);
  const desde = new Date(ahora.getTime() - DIAS_VIGENCIA_TOKEN * 86_400_000);
  const viajes = await prisma.viaje.findMany({
    where: {
      OR: quien,
      archivado: false,
      estado: { in: [...ESTADOS_VIAJE_ACTIVO] },
      AND: [
        { OR: [{ fecha: null }, { fecha: { lte: finDeHoy } }] },
        { OR: [{ fecha: { gte: desde } }, { fecha: null, createdAt: { gte: desde } }] },
      ],
    },
    select: { id: true, numero: true, estado: true, origen: true, destino: true, contenedorNum: true, fecha: true },
    orderBy: [{ fecha: "asc" }, { createdAt: "asc" }],
    take: 20,
  });
  const orden: Record<string, number> = { EN_TPR: 0, EN_CURSO: 1, PENDIENTE: 2 };
  return viajes.sort((a, b) => orden[a.estado] - orden[b.estado])[0] ?? null;
}

/** Lo que ve el celular: a quién está asignado y el viaje actual (con el token para subir EIR/pesadas). */
export async function estadoParaCelular(d: NonNullable<Awaited<ReturnType<typeof dispositivoPorToken>>>) {
  const viaje = await viajeActivoDe(d);
  const trackingToken = viaje ? await asegurarTrackingToken(viaje.id) : null;
  return {
    nombre: d.nombre,
    camion: d.vehiculo?.patente ?? null,
    chofer: d.empleado ? [d.empleado.nombre, d.empleado.apellido].filter(Boolean).join(" ") : null,
    viaje: viaje
      ? {
          id: viaje.id,
          numero: viaje.numero,
          estado: viaje.estado,
          origen: viaje.origen,
          destino: viaje.destino,
          contenedor: viaje.contenedorNum,
          token: trackingToken,
        }
      : null,
  };
}
