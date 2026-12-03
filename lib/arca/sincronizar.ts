// Importa a la base las facturas emitidas que ya existen en ARCA (FECompConsultar). Solo lectura contra ARCA.
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { leerConfig, type Ambiente } from "./config";
import { deYyyymmdd, r2, TIPOS } from "./factura";
import { produccionHabilitada } from "./servicio";
import { obtenerTA } from "./wsaa";
import { consultarComprobante, ultimoAutorizado, type ComprobanteConsultado } from "./wsfe";
import { soloDigitosCuit } from "../comprobantes-arca";

/** Tope de comprobantes consultados por corrida (cada uno es una llamada SOAP). */
export const MAX_POR_CORRIDA = 150;

const CANDADO = "arca-lock:sincronizar";
const CANDADO_TTL_MS = 5 * 60_000;

export type ResultadoTipo = {
  tipo: string;
  ultimoArca: number;
  ultimoBase: number;
  creados: number;
  actualizados: number;
  inexistentes: number;
  conflictos: string[];
  errores: string[];
  pendientes: number; // quedan por traer en otra corrida
};

export type ResultadoSync = { ambiente: Ambiente; puntoVenta: number; tipos: ResultadoTipo[] };

/** Ambiente al que pertenece una factura guardada (null = importada de ARCA real por CSV/manual). */
function ambienteDe(arcaAmbiente: string | null): Ambiente {
  return arcaAmbiente === "homologacion" ? "homologacion" : "produccion";
}

async function conCandado<T>(fn: () => Promise<T>): Promise<T> {
  const viejo = await prisma.configSecreto.findUnique({ where: { clave: CANDADO }, select: { updatedAt: true } });
  if (viejo && Date.now() - viejo.updatedAt.getTime() > CANDADO_TTL_MS) {
    await prisma.configSecreto.deleteMany({ where: { clave: CANDADO, updatedAt: viejo.updatedAt } });
  }
  try {
    await prisma.configSecreto.create({ data: { clave: CANDADO, valor: "-" } });
  } catch {
    throw new Error("Ya hay una sincronización en curso. Esperá a que termine.");
  }
  try {
    return await fn();
  } finally {
    await prisma.configSecreto.deleteMany({ where: { clave: CANDADO } });
  }
}

/** Último número de ese tipo/PV que ya está en la base para el ambiente dado. */
async function ultimoEnBase(ambiente: Ambiente, tipo: string, pv: string): Promise<number> {
  const filas = await prisma.factura.findMany({
    where: {
      movimiento: "emitida",
      tipo,
      puntoVenta: pv,
      ...(ambiente === "homologacion"
        ? { arcaAmbiente: "homologacion" }
        : { OR: [{ arcaAmbiente: null }, { arcaAmbiente: { not: "homologacion" } }] }),
    },
    select: { numero: true },
  });
  return filas.reduce((max, f) => Math.max(max, Number(f.numero) || 0), 0);
}

function importesEnPesos(c: ComprobanteConsultado) {
  const k = c.monId === "PES" ? 1 : c.monCotiz || 1;
  return {
    montoNeto: r2((c.neto + c.noGravado + c.exento) * k),
    iva: r2(c.iva * k),
    otrosTributos: r2(c.tributos * k),
    total: r2(c.total * k),
  };
}

export async function sincronizarEmitidas(): Promise<ResultadoSync> {
  const { ambiente, puntoVenta } = await leerConfig();
  if (ambiente === "produccion" && !produccionHabilitada()) {
    throw new Error("El ambiente configurado es producción y no está habilitado (ARCA_PRODUCCION_HABILITADA). No se consulta nada.");
  }
  return conCandado(async () => {
    const ta = await obtenerTA(ambiente);
    const pv = String(puntoVenta).padStart(4, "0");
    const clientes = await prisma.cliente.findMany({
      where: { cuit: { not: null } },
      select: { cuit: true, nombre: true, empresa: true },
    });
    const porCuit = new Map<string, string>();
    for (const c of clientes) {
      const d = soloDigitosCuit(c.cuit);
      if (d) porCuit.set(d, (c.empresa?.trim() || c.nombre).slice(0, 200));
    }

    let presupuesto = MAX_POR_CORRIDA;
    const tipos: ResultadoTipo[] = [];
    for (const t of [TIPOS.A, TIPOS.B]) {
      const r: ResultadoTipo = {
        tipo: t.label, ultimoArca: 0, ultimoBase: 0, creados: 0, actualizados: 0, inexistentes: 0,
        conflictos: [], errores: [], pendientes: 0,
      };
      tipos.push(r);
      try {
        r.ultimoArca = await ultimoAutorizado(ambiente, ta, puntoVenta, t.cod);
        r.ultimoBase = await ultimoEnBase(ambiente, t.label, pv);
      } catch (e) {
        r.errores.push(e instanceof Error ? e.message : String(e));
        continue;
      }
      let n = r.ultimoBase + 1;
      for (; n <= r.ultimoArca && presupuesto > 0; n++, presupuesto--) {
        try {
          const q = await consultarComprobante(ambiente, ta, puntoVenta, t.cod, n);
          if (!q.comprobante) {
            if (q.inexistente) r.inexistentes++;
            else r.errores.push(`Nº ${n}: ${q.errores.map((e) => `${e.code} ${e.msg}`).join("; ") || "sin datos"}`);
            continue;
          }
          await guardar(ambiente, t.label, pv, n, q.comprobante, porCuit, r);
        } catch (e) {
          r.errores.push(`Nº ${n}: ${e instanceof Error ? e.message : String(e)}`);
          if (r.errores.length > 10) break; // ARCA caído: no seguir martillando
        }
      }
      r.pendientes = Math.max(0, r.ultimoArca - n + 1);
    }
    return { ambiente, puntoVenta, tipos };
  });
}

async function guardar(
  ambiente: Ambiente,
  tipo: string,
  pv: string,
  n: number,
  c: ComprobanteConsultado,
  porCuit: Map<string, string>,
  r: ResultadoTipo
) {
  const numero = String(n).padStart(8, "0");
  const fecha = deYyyymmdd(c.fecha);
  if (!fecha) {
    r.errores.push(`Nº ${n}: fecha inválida`);
    return;
  }
  const cuit = c.docTipo === 80 || c.docTipo === 86 ? c.docNro : "";
  const importes = importesEnPesos(c);
  const arca = {
    cae: c.cae,
    caeVencimiento: deYyyymmdd(c.caeVto),
    arcaAmbiente: ambiente,
    arcaRespuesta: {
      fuente: "FECompConsultar",
      resultado: c.resultado,
      concepto: c.concepto,
      docTipo: c.docTipo,
      monId: c.monId,
      monCotiz: c.monCotiz,
    } as Prisma.InputJsonObject,
  };

  // Dedupe por comprobante (tipo + PV + número), sin importar cómo se haya cargado antes.
  const existentes = await prisma.factura.findMany({
    where: { movimiento: "emitida", tipo, puntoVenta: pv, numero },
    select: { id: true, arcaAmbiente: true, cae: true },
  });
  const mismo = existentes.find((f) => ambienteDe(f.arcaAmbiente) === ambiente);
  if (existentes.length && !mismo) {
    r.conflictos.push(`${tipo} ${pv}-${numero}: ya existe un comprobante de otro ambiente, no se toca`);
    return;
  }
  if (mismo) {
    // Solo completa datos de ARCA; no pisa viaje, estado ni razón social cargados en el admin.
    await prisma.factura.update({ where: { id: mismo.id }, data: { ...arca, ...importes, fecha } });
    r.actualizados++;
    return;
  }
  try {
    await prisma.factura.create({
      data: {
        movimiento: "emitida",
        tipo,
        puntoVenta: pv,
        numero,
        fecha,
        cuit,
        razonSocial: (cuit && porCuit.get(cuit)) || (cuit ? `CUIT ${cuit}` : "Consumidor final"),
        ...importes,
        ...arca,
        origen: "arca-sync",
      },
    });
    r.creados++;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      r.conflictos.push(`${tipo} ${pv}-${numero}: ya existía (carga simultánea)`);
      return;
    }
    throw e;
  }
}
