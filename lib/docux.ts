// Sincronización del estado de los vehículos en TPR (DocUX, docs.tpr.com.ar).
// DocUX pide login, así que lo lee un script en la PC de la oficina (scripts/docux/sync.mjs, con la
// contraseña en el Administrador de credenciales de Windows) y manda el resultado acá. El admin
// nunca ve la contraseña de DocUX.
import { prisma } from "./prisma";
import { normalizarPatente } from "./eir";
import { ESTADOS_TPR } from "./constants";
import { fechaISO, estadosSeguro } from "./documento-vehiculo";
import { vincularEmpleado } from "./vinculos";

export const CLAVE_ULTIMO_SYNC = "docux:ultimo-sync";

export type VehiculoDocux = {
  patente: string;
  /** habilitado | pendiente | no_registrado (ya mapeado por el script desde el estado de DocUX). */
  estado: string;
  /** Texto corto de DocUX: qué documento falta o está observado. */
  detalle?: string | null;
  /** Vencimiento de la póliza según DocUX (YYYY-MM-DD). */
  polizaVence?: string | null;
};

/** Documento de la empresa o de una persona (chofer) según DocUX. */
export type DocumentoDocux = {
  ambito: "empresa" | "persona";
  /** Nombre como figura en DocUX ("LEZCANO, PEDRO"); para la empresa, su razón social. */
  ente: string;
  dni: string | null;
  /** Empleado del admin al que corresponde (por DNI/CUIL o apellido y nombre), si se reconoce. */
  empleadoId?: string | null;
  doc: string;
  /** Texto de DocUX: Aprobado, Pendiente, Rechazado, Sin cargar, Vencido… */
  estado: string;
  aprobado: boolean;
  vence: string | null; // YYYY-MM-DD
  motivo: string | null;
};

/** Control de cada vehículo activo después del sync: seguro en el admin vs. póliza en DocUX. */
export type ControlVehiculo = {
  patente: string;
  tpr: string | null;
  seguro: string;
  polizaAdmin: string | null;
  /** Vencimiento del próximo cupón sin pagar. */
  pagoHasta: string | null;
  impagas: number;
  polizaDocux: string | null;
};

export type ResumenSync = {
  fecha: string; // ISO
  leidos: number;
  completo: boolean;
  cambios: { patente: string; antes: string | null; despues: string }[];
  /** Están en DocUX pero no en el admin. */
  sinAdmin: string[];
  /** Detalle de DocUX por patente (para mostrarlo en la ficha). */
  detalle: Record<string, { estado: string; detalle: string | null; polizaVence?: string | null }>;
  /** Documentos de la empresa y de los choferes (desde el sync que los incluye). */
  documentos?: DocumentoDocux[];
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
    out.push({ patente, estado, detalle, polizaVence: fechaISO(o.polizaVence) });
  }
  return out;
}

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

export function parsearDocumentos(body: unknown): DocumentoDocux[] | string {
  const ds = (body as { documentos?: unknown })?.documentos;
  if (ds === undefined) return [];
  if (!Array.isArray(ds) || ds.length > 300) return "documentos: lista de hasta 300";
  const out: DocumentoDocux[] = [];
  for (const d of ds) {
    const o = (d ?? {}) as Record<string, unknown>;
    const ambito = o.ambito === "empresa" || o.ambito === "persona" ? o.ambito : null;
    const ente = txt(o.ente, 120);
    const doc = txt(o.doc, 80);
    if (!ambito || !ente || !doc) return "documento inválido";
    const dni = String(o.dni ?? "").replace(/\D/g, "");
    out.push({
      ambito,
      ente,
      dni: dni.length >= 6 && dni.length <= 11 ? dni : null,
      doc,
      estado: txt(o.estado, 40) ?? "Sin cargar",
      aprobado: o.aprobado === true,
      vence: fechaISO(o.vence),
      motivo: txt(o.motivo, 200),
    });
  }
  return out;
}

/** Empleado del admin para cada persona de DocUX: primero por DNI (dentro del CUIL), si no por nombre. */
async function vincularPersonas(docs: DocumentoDocux[]): Promise<DocumentoDocux[]> {
  const empleados = await prisma.empleado.findMany({ where: { cuit: { not: null } }, select: { id: true, cuit: true } });
  const cache = new Map<string, string | null>();
  for (const d of docs) {
    if (d.ambito !== "persona") continue;
    const k = `${d.dni ?? ""}|${d.ente}`;
    if (!cache.has(k)) {
      const porDni = d.dni
        ? empleados.filter((e) => {
            const c = (e.cuit ?? "").replace(/\D/g, "");
            return c === d.dni || (c.length === 11 && c.slice(2, 10).replace(/^0+/, "") === d.dni!.replace(/^0+/, ""));
          })
        : [];
      cache.set(k, porDni.length === 1 ? porDni[0].id : await vincularEmpleado(d.ente));
    }
    d.empleadoId = cache.get(k) ?? null;
  }
  return docs;
}

/**
 * Aplica lo leído en DocUX: cada vehículo listado toma su estado; los vehículos activos del admin que
 * no figuran en DocUX pasan a "falta alta" (solo con `completo`), salvo los "No entra a TPR" (eso lo decide la empresa).
 */
export async function aplicarSyncDocux(
  lista: VehiculoDocux[],
  completo: boolean,
  documentos: DocumentoDocux[] = []
): Promise<ResumenSync & { control: ControlVehiculo[] }> {
  const porPatente = new Map(lista.map((v) => [v.patente, v]));
  const vehiculos = await prisma.vehiculo.findMany({
    select: { id: true, patente: true, tpr: true, activo: true, ciaSeguro: true, seguroPagoHasta: true },
  });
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
    detalle: Object.fromEntries(lista.map((v) => [v.patente, { estado: v.estado, detalle: v.detalle ?? null, polizaVence: v.polizaVence ?? null }])),
    documentos: await vincularPersonas(documentos),
  };

  await prisma.$transaction([
    ...updates.map((u) => prisma.vehiculo.update({ where: { id: u.id }, data: { tpr: u.tpr } })),
    prisma.configSecreto.upsert({
      where: { clave: CLAVE_ULTIMO_SYNC },
      create: { clave: CLAVE_ULTIMO_SYNC, valor: resumen.fecha, meta: resumen },
      update: { valor: resumen.fecha, meta: resumen },
    }),
  ]);

  // Para el log del script: cómo está el seguro de cada vehículo activo (admin) vs. la póliza en DocUX.
  const activos = vehiculos.filter((v) => v.activo);
  const seguros = await estadosSeguro(activos);
  const control: ControlVehiculo[] = activos.map((v) => {
    const p = normalizarPatente(v.patente) ?? v.patente;
    const s = seguros[v.id];
    return {
      patente: v.patente,
      tpr: updates.find((u) => u.id === v.id)?.tpr ?? v.tpr,
      seguro: s.estado,
      polizaAdmin: s.vence?.slice(0, 10) ?? null,
      pagoHasta: s.proximo?.vence.slice(0, 10) ?? null,
      impagas: s.impagas,
      polizaDocux: porPatente.get(p)?.polizaVence ?? null,
    };
  });
  return { ...resumen, control };
}

export async function ultimoSyncDocux(): Promise<ResumenSync | null> {
  const r = await prisma.configSecreto.findUnique({ where: { clave: CLAVE_ULTIMO_SYNC }, select: { meta: true } });
  return (r?.meta as ResumenSync | null) ?? null;
}
