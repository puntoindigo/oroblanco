// Sincronización del estado de los vehículos en TPR (DocUX, docs.tpr.com.ar).
// DocUX pide login, así que lo lee un script en la PC de la oficina (scripts/docux/sync.mjs, con la
// contraseña en el Administrador de credenciales de Windows) y manda el resultado acá. El admin
// nunca ve la contraseña de DocUX.
import { prisma } from "./prisma";
import { normalizarPatente } from "./eir";
import { ESTADOS_TPR } from "./constants";

export const CLAVE_ULTIMO_SYNC = "docux:ultimo-sync";

export type VehiculoDocux = {
  patente: string;
  /** habilitado | pendiente | no_registrado (ya mapeado por el script desde el estado de DocUX). */
  estado: string;
  /** Texto corto de DocUX: qué documento falta o está observado. */
  detalle?: string | null;
};

export type ResumenSync = {
  fecha: string; // ISO
  leidos: number;
  completo: boolean;
  cambios: { patente: string; antes: string | null; despues: string }[];
  /** Están en DocUX pero no en el admin. */
  sinAdmin: string[];
  /** Detalle de DocUX por patente (para mostrarlo en la ficha). */
  detalle: Record<string, { estado: string; detalle: string | null }>;
};

export function parsearPayload(body: unknown): VehiculoDocux[] | string {
  const vs = (body as { vehiculos?: unknown })?.vehiculos;
  if (!Array.isArray(vs) || vs.length === 0 || vs.length > 500) return "vehiculos: lista de 1 a 500";
  const out: VehiculoDocux[] = [];
  for (const v of vs) {
    const o = (v ?? {}) as Record<string, unknown>;
    const patente = normalizarPatente(o.patente);
    if (!patente || patente.length < 5 || patente.length > 10) return `patente inválida: ${String(o.patente).slice(0, 20)}`;
    const estado = String(o.estado ?? "");
    if (!ESTADOS_TPR[estado] || estado === "no_va") return `estado inválido para ${patente}`;
    const detalle = typeof o.detalle === "string" ? o.detalle.trim().slice(0, 300) || null : null;
    out.push({ patente, estado, detalle });
  }
  return out;
}

/**
 * Aplica lo leído en DocUX: cada vehículo listado toma su estado; los vehículos activos del admin que
 * no figuran en DocUX pasan a "falta alta" (solo con `completo`), salvo los "No entra a TPR" (eso lo decide la empresa).
 */
export async function aplicarSyncDocux(lista: VehiculoDocux[], completo: boolean): Promise<ResumenSync> {
  const porPatente = new Map(lista.map((v) => [v.patente, v]));
  const vehiculos = await prisma.vehiculo.findMany({ select: { id: true, patente: true, tpr: true, activo: true } });
  const cambios: ResumenSync["cambios"] = [];
  const updates: { id: string; tpr: string }[] = [];
  const vistos = new Set<string>();

  for (const v of vehiculos) {
    const p = normalizarPatente(v.patente) ?? v.patente;
    const d = porPatente.get(p);
    let nuevo: string | null = null;
    if (d) {
      vistos.add(p);
      nuevo = d.estado;
    } else if (completo && v.activo && v.tpr !== "no_va") {
      // Solo si el script confirma que leyó la lista entera (si no, uno que no apareció no es "falta alta").
      nuevo = "no_registrado";
    }
    if (nuevo && nuevo !== v.tpr) {
      updates.push({ id: v.id, tpr: nuevo });
      cambios.push({ patente: v.patente, antes: v.tpr, despues: nuevo });
    }
  }

  const resumen: ResumenSync = {
    fecha: new Date().toISOString(),
    leidos: lista.length,
    completo,
    cambios,
    sinAdmin: lista.map((v) => v.patente).filter((p) => !vistos.has(p)),
    detalle: Object.fromEntries(lista.map((v) => [v.patente, { estado: v.estado, detalle: v.detalle ?? null }])),
  };

  await prisma.$transaction([
    ...updates.map((u) => prisma.vehiculo.update({ where: { id: u.id }, data: { tpr: u.tpr } })),
    prisma.configSecreto.upsert({
      where: { clave: CLAVE_ULTIMO_SYNC },
      create: { clave: CLAVE_ULTIMO_SYNC, valor: resumen.fecha, meta: resumen },
      update: { valor: resumen.fecha, meta: resumen },
    }),
  ]);
  return resumen;
}

export async function ultimoSyncDocux(): Promise<ResumenSync | null> {
  const r = await prisma.configSecreto.findUnique({ where: { clave: CLAVE_ULTIMO_SYNC }, select: { meta: true } });
  return (r?.meta as ResumenSync | null) ?? null;
}
