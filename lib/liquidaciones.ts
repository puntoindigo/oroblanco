// Liquidaciones de choferes — consultas y escritura (solo servidor). El cálculo puro está en
// lib/liquidacion-calculo.ts; acá el servidor recalcula siempre los montos (nunca confía en el cliente).
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  calcularLiquidacion,
  ESTADOS_LIQUIDABLES,
  rangoPeriodo,
  type EntradaLiquidacion,
  type ParamsLiquidacion,
} from "./liquidacion-calculo";

/** Error de regla de negocio (se devuelve al cliente con su mensaje y status). */
export class ErrorLiquidacion extends Error {
  constructor(
    message: string,
    public status = 409
  ) {
    super(message);
  }
}

export function nombreEmpleado(e: { nombre: string; apellido: string | null }): string {
  return [e.nombre, e.apellido].filter(Boolean).join(" ");
}

const SELECT_VIAJE = {
  id: true,
  fecha: true,
  createdAt: true,
  estado: true,
  origen: true,
  destino: true,
  cliente: true,
  empresa: true,
  contenedorNum: true,
  precio: true,
  precioConIva: true,
  empleadoId: true,
  liquidacionId: true,
} satisfies Prisma.ViajeSelect;

export type ViajeParaLiquidar = Prisma.ViajeGetPayload<{ select: typeof SELECT_VIAJE }>;

function filtroPeriodo(desde: Date, hasta: Date): Prisma.ViajeWhereInput {
  const r = rangoPeriodo(desde, hasta);
  // Si el viaje no tiene fecha cargada se usa la de alta.
  return { OR: [{ fecha: r }, { fecha: null, createdAt: r }] };
}

/** Viajes del chofer en el período, en estado liquidable y todavía sin liquidar. */
export async function viajesDisponibles(empleadoId: string, desde: Date, hasta: Date): Promise<ViajeParaLiquidar[]> {
  return prisma.viaje.findMany({
    where: {
      empleadoId,
      liquidacionId: null,
      estado: { in: [...ESTADOS_LIQUIDABLES] },
      ...filtroPeriodo(desde, hasta),
    },
    select: SELECT_VIAJE,
    orderBy: [{ fecha: "asc" }, { createdAt: "asc" }],
  });
}

export type DetalleViaje = {
  id: string;
  fecha: string;
  origen: string;
  destino: string;
  contenedorNum: string | null;
  precioNeto: number;
  importe: number;
};

function armarDetalle(viajes: ViajeParaLiquidar[], params: ParamsLiquidacion) {
  const calc = calcularLiquidacion(viajes, params);
  const porId = new Map(calc.detalle.map((d) => [d.id, d]));
  const detalle: DetalleViaje[] = viajes.map((v) => ({
    id: v.id,
    fecha: (v.fecha ?? v.createdAt).toISOString(),
    origen: v.origen,
    destino: v.destino,
    contenedorNum: v.contenedorNum,
    precioNeto: porId.get(v.id)!.precioNeto,
    importe: porId.get(v.id)!.importe,
  }));
  return { calc, detalle };
}

/**
 * Crea la liquidación en borrador y marca sus viajes, todo en una transacción. Revalida en el server
 * que cada viaje sea del chofer, esté en estado liquidable, dentro del período y sin liquidar; el
 * `updateMany ... where liquidacionId = null` garantiza que un viaje no quede en dos liquidaciones
 * aunque haya dos altas concurrentes (la segunda ve count menor y hace rollback).
 */
export async function crearLiquidacion(e: EntradaLiquidacion) {
  return prisma.$transaction(async (tx) => {
    const empleado = await tx.empleado.findUnique({ where: { id: e.empleadoId }, select: { id: true } });
    if (!empleado) throw new ErrorLiquidacion("Chofer no encontrado", 404);

    const r = rangoPeriodo(e.desde, e.hasta);
    const viajes = await tx.viaje.findMany({ where: { id: { in: e.viajeIds } }, select: SELECT_VIAJE });
    if (viajes.length !== e.viajeIds.length) throw new ErrorLiquidacion("Algún viaje no existe", 400);
    for (const v of viajes) {
      if (v.empleadoId !== e.empleadoId) throw new ErrorLiquidacion("Hay viajes de otro chofer", 400);
      if (!(ESTADOS_LIQUIDABLES as readonly string[]).includes(v.estado))
        throw new ErrorLiquidacion("Hay viajes en un estado que no se puede liquidar", 400);
      if (v.liquidacionId) throw new ErrorLiquidacion("Algún viaje ya está en otra liquidación");
      const f = v.fecha ?? v.createdAt;
      if (f < r.gte || f >= r.lt) throw new ErrorLiquidacion("Hay viajes fuera del período", 400);
    }
    viajes.sort((a, b) => (a.fecha ?? a.createdAt).getTime() - (b.fecha ?? b.createdAt).getTime());

    let armado;
    try {
      armado = armarDetalle(viajes, e.params);
    } catch (err) {
      throw new ErrorLiquidacion(err instanceof Error ? err.message : "Cálculo inválido", 400);
    }
    const { calc, detalle } = armado;

    const liq = await tx.liquidacion.create({
      data: {
        empleadoId: e.empleadoId,
        desde: e.desde,
        hasta: e.hasta,
        modo: e.params.modo,
        montoPorViaje: e.params.montoPorViaje,
        porcentaje: e.params.porcentaje,
        cantidadViajes: calc.cantidadViajes,
        subtotal: calc.subtotal,
        adelantos: calc.adelantos,
        total: calc.total,
        notas: e.notas,
        detalle: detalle as unknown as Prisma.InputJsonValue,
      },
    });

    const upd = await tx.viaje.updateMany({
      where: {
        id: { in: e.viajeIds },
        empleadoId: e.empleadoId,
        liquidacionId: null,
        estado: { in: [...ESTADOS_LIQUIDABLES] },
      },
      data: { liquidacionId: liq.id },
    });
    if (upd.count !== e.viajeIds.length) throw new ErrorLiquidacion("Algún viaje ya fue liquidado en otra liquidación");
    return liq;
  });
}

/** Recalcula una liquidación en borrador con nuevos parámetros (sobre sus viajes actuales). */
export async function recalcularLiquidacion(id: string, params: Required<ParamsLiquidacion>, notas: string | null) {
  return prisma.$transaction(async (tx) => {
    const liq = await tx.liquidacion.findUnique({ where: { id }, select: { estado: true } });
    if (!liq) throw new ErrorLiquidacion("Liquidación no encontrada", 404);
    if (liq.estado !== "borrador") throw new ErrorLiquidacion("Solo se puede editar una liquidación en borrador");
    const viajes = await tx.viaje.findMany({
      where: { liquidacionId: id },
      select: SELECT_VIAJE,
      orderBy: [{ fecha: "asc" }, { createdAt: "asc" }],
    });
    let armado;
    try {
      armado = armarDetalle(viajes, params);
    } catch (err) {
      throw new ErrorLiquidacion(err instanceof Error ? err.message : "Cálculo inválido", 400);
    }
    const { calc, detalle } = armado;
    const upd = await tx.liquidacion.updateMany({
      where: { id, estado: "borrador" },
      data: {
        modo: params.modo,
        montoPorViaje: params.montoPorViaje,
        porcentaje: params.porcentaje,
        cantidadViajes: calc.cantidadViajes,
        subtotal: calc.subtotal,
        adelantos: calc.adelantos,
        total: calc.total,
        notas,
        detalle: detalle as unknown as Prisma.InputJsonValue,
      },
    });
    if (upd.count !== 1) throw new ErrorLiquidacion("La liquidación cambió de estado");
    return tx.liquidacion.findUnique({ where: { id } });
  });
}

/** Borra una liquidación en borrador y libera sus viajes. */
export async function borrarLiquidacion(id: string) {
  await prisma.$transaction(async (tx) => {
    const liq = await tx.liquidacion.findUnique({ where: { id }, select: { estado: true } });
    if (!liq) throw new ErrorLiquidacion("Liquidación no encontrada", 404);
    if (liq.estado !== "borrador") throw new ErrorLiquidacion("Una liquidación pagada no se puede borrar");
    await tx.viaje.updateMany({ where: { liquidacionId: id }, data: { liquidacionId: null } });
    const del = await tx.liquidacion.deleteMany({ where: { id, estado: "borrador" } });
    if (del.count !== 1) throw new ErrorLiquidacion("La liquidación cambió de estado");
  });
}

/** Marca la liquidación como pagada y registra el Gasto (tipo SUELDO) por el total. */
export async function pagarLiquidacion(id: string, fechaPago: Date) {
  return prisma.$transaction(async (tx) => {
    const liq = await tx.liquidacion.findUnique({
      where: { id },
      include: { empleado: { select: { nombre: true, apellido: true } } },
    });
    if (!liq) throw new ErrorLiquidacion("Liquidación no encontrada", 404);
    if (liq.estado !== "borrador") throw new ErrorLiquidacion("La liquidación ya está pagada");

    const marca = await tx.liquidacion.updateMany({
      where: { id, estado: "borrador" },
      data: { estado: "pagada", fechaPago },
    });
    if (marca.count !== 1) throw new ErrorLiquidacion("La liquidación ya está pagada");

    if (liq.total > 0) {
      const f = (d: Date) => d.toLocaleDateString("es-AR", { timeZone: "UTC" });
      const gasto = await tx.gasto.create({
        data: {
          fecha: fechaPago,
          descripcion: `Liquidación chofer ${nombreEmpleado(liq.empleado)} (${f(liq.desde)} – ${f(liq.hasta)})`.slice(0, 300),
          monto: liq.total,
          tipo: "SUELDO",
        },
      });
      await tx.liquidacion.update({ where: { id }, data: { gastoId: gasto.id } });
    }
    return tx.liquidacion.findUnique({ where: { id } });
  });
}
