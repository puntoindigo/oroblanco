// Reportes para el dueño y el contador (/admin/reportes). Solo servidor (usa Prisma).
// Los cálculos puros están en ./reportes-calculo (testeados en scripts/test-reportes.mts).
import { prisma } from "./prisma";
import { clienteLabel } from "./utils";
import { listarCuentas } from "./cuenta-corriente";
import {
  armarLibroIva, calcularMargen, facturadoMes, gastosPorCategoria, MOVIMIENTO_LIBRO, posicionIva, r2, rangoMes,
  topClientes, viajesPorEstado, type FacturaIva, type LibroIva, type Mes, type ViajeExport,
} from "./reportes-calculo";

const SELECT_FACTURA_IVA = {
  id: true, fecha: true, tipo: true, puntoVenta: true, numero: true, cuit: true, razonSocial: true,
  montoNeto: true, iva: true, otrosTributos: true, total: true, arcaAmbiente: true,
} as const;

/** Facturas del mes de un movimiento, sin las de homologación (ARCA de prueba). */
export async function facturasDelMes(mes: Mes, movimiento: "emitida" | "recibida"): Promise<FacturaIva[]> {
  return prisma.factura.findMany({
    where: {
      movimiento,
      fecha: rangoMes(mes),
      OR: [{ arcaAmbiente: null }, { arcaAmbiente: { not: "homologacion" } }],
    },
    select: SELECT_FACTURA_IVA,
    orderBy: [{ fecha: "asc" }, { numero: "asc" }],
  });
}

export async function libroIva(mes: Mes, libro: LibroIva) {
  return armarLibroIva(await facturasDelMes(mes, MOVIMIENTO_LIBRO[libro]));
}

export async function librosIva(mes: Mes) {
  const [ventas, compras] = await Promise.all([libroIva(mes, "ventas"), libroIva(mes, "compras")]);
  return { ventas, compras, posicion: posicionIva(ventas.totales, compras.totales) };
}

/** Viajes del mes: por fecha del viaje, o por fecha de alta si no tiene fecha. */
function whereViajesMes(mes: Mes) {
  const r = rangoMes(mes);
  return { OR: [{ fecha: r }, { fecha: null, createdAt: r }] };
}

export const ORDEN_ESTADOS = [
  "PRESUPUESTO", "PENDIENTE", "EN_CURSO", "EN_TPR", "EIR_RECIBIDO", "FACTURADO", "COBRADO", "CANCELADO",
] as const;

const nombrePersona = (e: { nombre: string; apellido: string | null } | null) =>
  e ? [e.apellido, e.nombre].filter(Boolean).join(", ") : null;

export async function resumenMensual(mes: Mes, hoy = new Date()) {
  const r = rangoMes(mes);
  const [viajes, emitidas, pagos, gastos, liquidaciones, mantenimientos, cuentas] = await Promise.all([
    prisma.viaje.findMany({ where: whereViajesMes(mes), select: { estado: true } }),
    facturasDelMes(mes, "emitida"),
    prisma.pago.findMany({ where: { fecha: r }, select: { monto: true, tipo: true } }),
    prisma.gasto.findMany({ where: { fecha: r }, select: { tipo: true, monto: true } }),
    prisma.liquidacion.findMany({
      where: { estado: "pagada", fechaPago: r },
      select: {
        id: true, desde: true, hasta: true, fechaPago: true, cantidadViajes: true, total: true, gastoId: true,
        empleado: { select: { nombre: true, apellido: true } },
      },
      orderBy: { fechaPago: "asc" },
    }),
    prisma.mantenimiento.findMany({
      where: { fecha: r },
      select: {
        id: true, fecha: true, tipo: true, costo: true, proveedor: true, gastoId: true,
        vehiculo: { select: { patente: true } },
      },
      orderBy: { fecha: "asc" },
    }),
    listarCuentas(hoy),
  ]);

  const facturado = facturadoMes(emitidas);
  const gastosCat = gastosPorCategoria(gastos);
  const gastosTotal = r2(gastos.reduce((s, g) => s + g.monto, 0));
  const margen = calcularMargen({
    facturadoNeto: facturado.neto,
    gastos: gastosTotal,
    liquidaciones: liquidaciones.map((l) => ({ total: l.total, gastoId: l.gastoId })),
    mantenimientos: mantenimientos.map((x) => ({ costo: x.costo, gastoId: x.gastoId })),
  });

  return {
    viajes: { total: viajes.length, porEstado: viajesPorEstado(viajes, ORDEN_ESTADOS) },
    facturado,
    cobrado: { total: r2(pagos.reduce((s, p) => s + p.monto, 0)), cantidad: pagos.length },
    gastos: { total: gastosTotal, porCategoria: gastosCat },
    liquidaciones: {
      total: r2(liquidaciones.reduce((s, l) => s + l.total, 0)),
      filas: liquidaciones.map((l) => ({
        id: l.id, chofer: nombrePersona(l.empleado) ?? "—", desde: l.desde, hasta: l.hasta,
        fechaPago: l.fechaPago, viajes: l.cantidadViajes, total: l.total, registradaComoGasto: !!l.gastoId,
      })),
    },
    mantenimiento: {
      total: r2(mantenimientos.reduce((s, x) => s + (x.costo ?? 0), 0)),
      filas: mantenimientos.map((x) => ({
        id: x.id, fecha: x.fecha, tipo: x.tipo, vehiculo: x.vehiculo.patente, proveedor: x.proveedor,
        costo: x.costo, registradoComoGasto: !!x.gastoId,
      })),
    },
    margen,
    deuda: {
      total: r2(cuentas.totales.saldo),
      tramos: cuentas.totales.tramos,
      deudores: cuentas.filas.filter((f) => f.saldo > 0.01).slice(0, 10),
      sinCliente: cuentas.sinCliente,
    },
    topClientes: topClientes(emitidas, 10),
  };
}

export type ResumenMensual = Awaited<ReturnType<typeof resumenMensual>>;

export async function viajesExport(mes: Mes): Promise<ViajeExport[]> {
  const viajes = await prisma.viaje.findMany({
    where: whereViajesMes(mes),
    select: {
      fecha: true, createdAt: true, estado: true, cliente: true, empresa: true, origen: true, destino: true,
      tipoCarga: true, contenedorNum: true, tipoContenedor: true, booking: true, armador: true,
      precio: true, precioConIva: true, nroRemito: true,
      clienteRel: { select: { nombre: true, empresa: true, cuit: true } },
      empleado: { select: { nombre: true, apellido: true } },
      vehiculo: { select: { patente: true } },
      facturas: {
        where: { OR: [{ arcaAmbiente: null }, { arcaAmbiente: { not: "homologacion" } }] },
        select: { tipo: true, puntoVenta: true, numero: true },
      },
    },
    orderBy: [{ fecha: "asc" }, { createdAt: "asc" }],
    take: 5000,
  });
  return viajes.map((v) => ({
    fecha: v.fecha ?? v.createdAt,
    estado: v.estado,
    cliente: v.clienteRel ? clienteLabel(v.clienteRel) : v.empresa?.trim() || v.cliente,
    cuitCliente: v.clienteRel?.cuit ?? null,
    origen: v.origen,
    destino: v.destino,
    tipoCarga: v.tipoCarga,
    contenedorNum: v.contenedorNum,
    tipoContenedor: v.tipoContenedor,
    booking: v.booking,
    armador: v.armador,
    chofer: nombrePersona(v.empleado),
    vehiculo: v.vehiculo?.patente ?? null,
    precio: v.precio,
    precioConIva: v.precioConIva,
    nroRemito: v.nroRemito,
    facturas: v.facturas.map((f) => `${f.tipo} ${f.puntoVenta}-${f.numero}`),
  }));
}
