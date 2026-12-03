// Facturas recibidas (proveedores): importación desde "Mis Comprobantes Recibidos" y conciliación con gastos.
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { proponerConciliacion, type FilaComprobante, type Propuesta } from "./comprobantes-arca";

export async function importarRecibidas(filas: FilaComprobante[]) {
  if (!filas.length) return { creadas: 0, existentes: 0 };
  // skipDuplicates sobre la clave única (movimiento, tipo, PV, número, CUIT emisor): nunca duplica.
  const r = await prisma.factura.createMany({
    data: filas.map((f) => ({
      movimiento: "recibida",
      tipo: f.tipo,
      puntoVenta: f.puntoVenta,
      numero: f.numero,
      fecha: f.fecha,
      cuit: f.cuit,
      razonSocial: f.razonSocial,
      montoNeto: f.montoNeto,
      iva: f.iva,
      otrosTributos: f.otrosTributos,
      total: f.total,
      cae: f.cae,
      origen: "csv",
    })),
    skipDuplicates: true,
  });
  return { creadas: r.count, existentes: filas.length - r.count };
}

export type RecibidaConPropuestas = {
  id: string;
  tipo: string;
  puntoVenta: string;
  numero: string;
  fecha: string;
  cuit: string;
  razonSocial: string;
  total: number;
  gasto: { id: string; descripcion: string; monto: number; fecha: string } | null;
  propuestas: (Propuesta & { descripcion: string; monto: number; fecha: string })[];
};

/** Últimas recibidas (conciliadas o no) con propuestas de gasto para las que no tienen. */
export async function recibidasParaConciliar(limite = 200): Promise<RecibidaConPropuestas[]> {
  const facturas = await prisma.factura.findMany({
    where: { movimiento: "recibida" },
    orderBy: { fecha: "desc" },
    take: limite,
    select: {
      id: true, tipo: true, puntoVenta: true, numero: true, fecha: true, cuit: true, razonSocial: true, total: true,
      gasto: { select: { id: true, descripcion: true, monto: true, fecha: true } },
    },
  });
  const sinGasto = facturas.filter((f) => !f.gasto);
  let gastos: { id: string; fecha: Date; monto: number; descripcion: string; proveedorCuit: string | null; nroComprobante: string | null }[] = [];
  if (sinGasto.length) {
    const t = sinGasto.map((f) => f.fecha.getTime());
    gastos = await prisma.gasto.findMany({
      where: {
        factura: null,
        fecha: { gte: new Date(Math.min(...t) - 7 * 864e5), lte: new Date(Math.max(...t) + 8 * 864e5) },
      },
      select: { id: true, fecha: true, monto: true, descripcion: true, proveedorCuit: true, nroComprobante: true },
      take: 5000,
    });
  }
  const porId = new Map(gastos.map((g) => [g.id, g]));
  return facturas.map((f) => ({
    id: f.id,
    tipo: f.tipo,
    puntoVenta: f.puntoVenta,
    numero: f.numero,
    fecha: f.fecha.toISOString(),
    cuit: f.cuit,
    razonSocial: f.razonSocial,
    total: f.total,
    gasto: f.gasto ? { ...f.gasto, fecha: f.gasto.fecha.toISOString() } : null,
    propuestas: f.gasto
      ? []
      : proponerConciliacion(f, gastos)
          .slice(0, 3)
          .map((p) => {
            const g = porId.get(p.gastoId)!;
            return { ...p, descripcion: g.descripcion, monto: g.monto, fecha: g.fecha.toISOString() };
          }),
  }));
}

/** Vincula (o desvincula con gastoId null) una factura recibida con un gasto. */
export async function vincularGasto(facturaId: string, gastoId: string | null) {
  const factura = await prisma.factura.findUnique({ where: { id: facturaId }, select: { movimiento: true, cuit: true } });
  if (!factura || factura.movimiento !== "recibida") throw new Error("Factura recibida no encontrada.");
  if (gastoId === null) {
    await prisma.factura.update({ where: { id: facturaId }, data: { gastoId: null } });
    return;
  }
  const gasto = await prisma.gasto.findUnique({
    where: { id: gastoId },
    select: { proveedorCuit: true, factura: { select: { id: true } } },
  });
  if (!gasto) throw new Error("Gasto no encontrado.");
  if (gasto.factura && gasto.factura.id !== facturaId) throw new Error("Ese gasto ya está conciliado con otra factura.");
  try {
    await prisma.$transaction([
      prisma.factura.update({ where: { id: facturaId }, data: { gastoId } }),
      ...(gasto.proveedorCuit ? [] : [prisma.gasto.update({ where: { id: gastoId }, data: { proveedorCuit: factura.cuit } })]),
    ]);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new Error("Ese gasto ya está conciliado con otra factura.");
    }
    throw e;
  }
}
