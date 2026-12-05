// Rentabilidad y alertas operativas. Solo servidor (usa Prisma).
import { prisma } from "./prisma";

export const IVA = 0.21;
export type Periodo = "mes" | "3m" | "anio";

export const PERIODO_LABELS: Record<Periodo, string> = {
  mes: "Este mes",
  "3m": "Últimos 3 meses",
  anio: "Último año",
};

export function desdePeriodo(p: Periodo, ahora = new Date()): Date {
  // Meses calendario en hora argentina (UTC-3): el mes arranca el día 1 a las 03:00 UTC.
  const ar = new Date(ahora.getTime() - 3 * 3600_000);
  const y = ar.getUTCFullYear();
  const m = ar.getUTCMonth();
  if (p === "mes") return new Date(Date.UTC(y, m, 1, 3));
  if (p === "3m") return new Date(Date.UTC(y, m - 2, 1, 3));
  return new Date(Date.UTC(y - 1, m + 1, 1, 3));
}

export function ingresoNeto(precio: number | null, precioConIva: boolean): number {
  if (!precio) return 0;
  return precioConIva ? precio / (1 + IVA) : precio;
}

/** "2026-12" en hora argentina. */
function mesAR(d: Date): string {
  const ar = new Date(d.getTime() - 3 * 3600_000);
  return `${ar.getUTCFullYear()}-${String(ar.getUTCMonth() + 1).padStart(2, "0")}`;
}

export type FilaViaje = {
  id: string;
  fecha: string | null;
  cliente: string;
  ruta: string;
  estado: string;
  vehiculo: string | null;
  ingreso: number;
  gastos: number;
  margen: number;
};

export type FilaGrupo = { clave: string; label: string; ingreso: number; gastos: number; margen: number; viajes: number };

export type Rentabilidad = {
  desde: string;
  porViaje: FilaViaje[];
  porVehiculo: FilaGrupo[];
  porCliente: FilaGrupo[];
  porMes: FilaGrupo[];
  totales: { ingreso: number; gastos: number; margen: number; viajes: number };
};

const FACTURABLES = ["FACTURADO", "COBRADO"] as const;

/**
 * Ingresos: viajes FACTURADO/COBRADO cuya fecha (o fecha de alta si no tiene) cae en el período.
 * Gastos: los gastos del período, imputados al viaje (Gasto.viajeId) y/o al vehículo
 * (Gasto.vehiculoId, o el vehículo del viaje). Un gasto sin viaje ni vehículo cuenta solo en totales/mes.
 */
export async function calcularRentabilidad(periodo: Periodo): Promise<Rentabilidad> {
  const desde = desdePeriodo(periodo);

  const [viajes, gastos] = await Promise.all([
    prisma.viaje.findMany({
      where: {
        estado: { in: [...FACTURABLES] },
        OR: [{ fecha: { gte: desde } }, { fecha: null, createdAt: { gte: desde } }],
      },
      select: {
        id: true, fecha: true, createdAt: true, cliente: true, empresa: true, origen: true, destino: true,
        estado: true, precio: true, precioConIva: true, vehiculoId: true, clienteId: true,
        vehiculo: { select: { patente: true } },
        clienteRel: { select: { nombre: true, empresa: true } },
        gastos: { select: { monto: true } },
      },
    }),
    prisma.gasto.findMany({
      where: { fecha: { gte: desde } },
      select: {
        monto: true, fecha: true, vehiculoId: true, viajeId: true,
        vehiculo: { select: { patente: true } },
        viaje: { select: { vehiculoId: true, vehiculo: { select: { patente: true } } } },
      },
    }),
  ]);

  const porViaje: FilaViaje[] = viajes.map((v) => {
    const ingreso = ingresoNeto(v.precio, v.precioConIva);
    const g = v.gastos.reduce((s, x) => s + x.monto, 0);
    return {
      id: v.id,
      fecha: (v.fecha ?? v.createdAt).toISOString(),
      cliente: v.clienteRel ? v.clienteRel.empresa?.trim() || v.clienteRel.nombre : v.empresa?.trim() || v.cliente,
      ruta: `${v.origen} → ${v.destino}`,
      estado: v.estado,
      vehiculo: v.vehiculo?.patente ?? null,
      ingreso,
      gastos: g,
      margen: ingreso - g,
    };
  });

  const grupo = (m: Map<string, FilaGrupo>, clave: string, label: string) => {
    let f = m.get(clave);
    if (!f) {
      f = { clave, label, ingreso: 0, gastos: 0, margen: 0, viajes: 0 };
      m.set(clave, f);
    }
    return f;
  };

  // Por vehículo
  const veh = new Map<string, FilaGrupo>();
  for (const v of viajes) {
    const f = grupo(veh, v.vehiculoId ?? "-", v.vehiculo?.patente ?? "Sin vehículo");
    f.ingreso += ingresoNeto(v.precio, v.precioConIva);
    f.viajes += 1;
  }
  for (const g of gastos) {
    const vehId = g.vehiculoId ?? g.viaje?.vehiculoId ?? null;
    const patente = g.vehiculo?.patente ?? g.viaje?.vehiculo?.patente ?? null;
    if (!vehId) continue;
    grupo(veh, vehId, patente ?? "?").gastos += g.monto;
  }

  // Por cliente (gastos: solo los imputados a viajes de ese cliente)
  const cli = new Map<string, FilaGrupo>();
  for (const [i, v] of viajes.entries()) {
    const fv = porViaje[i];
    const f = grupo(cli, v.clienteId ?? `txt:${fv.cliente.toLowerCase()}`, fv.cliente);
    f.ingreso += fv.ingreso;
    f.gastos += fv.gastos;
    f.viajes += 1;
  }

  // Por mes (todos los gastos del período)
  const mes = new Map<string, FilaGrupo>();
  for (const v of viajes) {
    const k = mesAR(v.fecha ?? v.createdAt);
    const f = grupo(mes, k, k);
    f.ingreso += ingresoNeto(v.precio, v.precioConIva);
    f.viajes += 1;
  }
  for (const g of gastos) {
    const k = mesAR(g.fecha);
    grupo(mes, k, k).gastos += g.monto;
  }

  const cerrar = (m: Map<string, FilaGrupo>) =>
    [...m.values()].map((f) => ({ ...f, margen: f.ingreso - f.gastos }));

  const ingresoTotal = porViaje.reduce((s, f) => s + f.ingreso, 0);
  const gastosTotal = gastos.reduce((s, g) => s + g.monto, 0);

  return {
    desde: desde.toISOString(),
    porViaje: porViaje.sort((a, b) => b.margen - a.margen),
    porVehiculo: cerrar(veh).sort((a, b) => b.margen - a.margen),
    porCliente: cerrar(cli).sort((a, b) => b.ingreso - a.ingreso),
    porMes: cerrar(mes).sort((a, b) => a.clave.localeCompare(b.clave)),
    totales: { ingreso: ingresoTotal, gastos: gastosTotal, margen: ingresoTotal - gastosTotal, viajes: porViaje.length },
  };
}

// ── Tablero operativo ──────────────────────────────────────────────────────

export const COLUMNAS_OPERATIVAS = ["PENDIENTE", "EN_CURSO", "EN_TPR", "EIR_RECIBIDO", "FACTURADO", "COBRADO"] as const;
export const COLUMNAS_EXTRA = ["PRESUPUESTO", "CANCELADO"] as const;

const HORA = 3600_000;
const DIA = 24 * HORA;

export type TarjetaViaje = {
  id: string;
  numero: number;
  estado: string;
  cliente: string;
  ruta: string;
  contenedor: string | null;
  chofer: string | null;
  camion: string | null;
  fecha: string | null;
  eirs: number;
  eirsSinRevisar: number;
  ubicacionAt: string | null;
  alertas: string[];
};

const SELECT_FACTURA_TABLERO = {
  id: true, fecha: true, total: true,
  pagos: { select: { montoAplicado: true, pago: { select: { monto: true } } } },
} as const;

/** Facturas de un viaje por Factura.viajeId y por el puente FacturaViaje, sin repetir (por id). */
export function unirFacturas<T extends { id: string }>(directas: T[], puente: T[]): T[] {
  const vistos = new Set<string>();
  return [...directas, ...puente].filter((f) => !vistos.has(f.id) && !!vistos.add(f.id));
}

/** Viajes para el tablero, con alertas calculadas. `incluirExtra` suma PRESUPUESTO y CANCELADO. */
export async function tarjetasTablero(incluirExtra: boolean, ahora = new Date()): Promise<TarjetaViaje[]> {
  const estados = incluirExtra ? [...COLUMNAS_OPERATIVAS, ...COLUMNAS_EXTRA] : [...COLUMNAS_OPERATIVAS];
  const haceUnAnio = new Date(ahora.getTime() - 365 * DIA);

  const viajes = await prisma.viaje.findMany({
    where: {
      archivado: false, // los archivados no van al tablero (lib/viajes-archivo.ts)
      estado: { in: estados },
      // COBRADO y CANCELADO crecen sin fin: solo los del último año.
      OR: [
        { estado: { notIn: ["COBRADO", "CANCELADO"] } },
        { updatedAt: { gte: haceUnAnio } },
      ],
    },
    select: {
      id: true, numero: true, estado: true, cliente: true, empresa: true, origen: true, destino: true,
      contenedorNum: true, fecha: true, createdAt: true, updatedAt: true, ubicacionAt: true,
      clienteRel: { select: { nombre: true, empresa: true } },
      empleado: { select: { nombre: true, apellido: true } },
      vehiculo: { select: { patente: true } },
      eirs: { select: { revisado: true, createdAt: true } },
      facturas: { select: SELECT_FACTURA_TABLERO },
      facturasViaje: { select: { factura: { select: SELECT_FACTURA_TABLERO } } },
    },
    orderBy: [{ fecha: "asc" }, { createdAt: "asc" }],
    take: 1000,
  });

  return viajes.map((v) => {
    const alertas: string[] = [];
    const t = ahora.getTime();

    if (v.estado === "EN_CURSO" || v.estado === "EN_TPR") {
      if (!v.ubicacionAt) alertas.push("Sin GPS: el chofer no compartió ubicación");
      else if (t - v.ubicacionAt.getTime() > 2 * HORA) alertas.push("Sin GPS hace más de 2 h");
    }

    if (v.estado === "EIR_RECIBIDO") {
      const ultimoEir = v.eirs.reduce<Date | null>((m, e) => (!m || e.createdAt > m ? e.createdAt : m), null);
      const desde = ultimoEir ?? v.updatedAt;
      if (t - desde.getTime() > 3 * DIA) alertas.push("EIR recibido hace más de 3 días sin facturar");
    }

    if (v.estado === "FACTURADO") {
      const facturas = unirFacturas(v.facturas, v.facturasViaje.map((fv) => fv.factura));
      const primera = facturas.reduce<Date | null>((m, f) => (!m || f.fecha < m ? f.fecha : m), null);
      const desde = primera ?? v.updatedAt;
      const total = facturas.reduce((s, f) => s + f.total, 0);
      const cobrado = facturas.reduce(
        (s, f) => s + f.pagos.reduce((a, p) => a + (p.montoAplicado ?? p.pago.monto), 0),
        0
      );
      const pendiente = facturas.length === 0 || cobrado < total - 1;
      if (pendiente && t - desde.getTime() > 30 * DIA) alertas.push("Facturado hace más de 30 días sin cobrar");
    }

    const sinRevisar = v.eirs.filter((e) => !e.revisado).length;
    return {
      id: v.id,
      numero: v.numero,
      estado: v.estado,
      cliente: v.clienteRel ? v.clienteRel.empresa?.trim() || v.clienteRel.nombre : v.empresa?.trim() || v.cliente,
      ruta: `${v.origen} → ${v.destino}`,
      contenedor: v.contenedorNum,
      chofer: v.empleado ? [v.empleado.apellido, v.empleado.nombre].filter(Boolean).join(", ") : null,
      camion: v.vehiculo?.patente ?? null,
      fecha: (v.fecha ?? null)?.toISOString() ?? null,
      eirs: v.eirs.length,
      eirsSinRevisar: sinRevisar,
      ubicacionAt: v.ubicacionAt?.toISOString() ?? null,
      alertas,
    };
  });
}

// ── Resumen de alertas (dashboard) ─────────────────────────────────────────

export type TipoAlerta = "gps" | "sinFacturar" | "sinCobrar";

/**
 * Clasifica las alertas que ya calcula `tarjetasTablero` (no las recalcula): las de EN_CURSO/EN_TPR son
 * de GPS, las de EIR_RECIBIDO son "sin facturar" y las de FACTURADO son "sin cobrar".
 */
export function tipoAlerta(estado: string): TipoAlerta | null {
  if (estado === "EN_CURSO" || estado === "EN_TPR") return "gps";
  if (estado === "EIR_RECIBIDO") return "sinFacturar";
  if (estado === "FACTURADO") return "sinCobrar";
  return null;
}

export function resumenAlertas(tarjetas: TarjetaViaje[]): Record<TipoAlerta, TarjetaViaje[]> {
  const out: Record<TipoAlerta, TarjetaViaje[]> = { gps: [], sinFacturar: [], sinCobrar: [] };
  for (const t of tarjetas) {
    if (t.alertas.length === 0) continue;
    const tipo = tipoAlerta(t.estado);
    if (tipo) out[tipo].push(t);
  }
  return out;
}
