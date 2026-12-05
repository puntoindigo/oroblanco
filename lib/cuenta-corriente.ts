// Cuenta corriente de clientes: saldo = facturas emitidas (− NC) − pagos aplicados, antigüedad y cobros.
// Los cálculos puros están en ./cuenta-corriente-calculo (testeados en scripts/test-comprobantes.mts).
import { prisma } from "./prisma";
import { clienteLabel } from "./utils";
import {
  calcularCuenta, importeFirmado, r2, resolverAplicaciones, validarAplicaciones, type PendienteFactura, type Tramo,
} from "./cuenta-corriente-calculo";

export { TRAMOS, type Tramo } from "./cuenta-corriente-calculo";

export const TIPOS_COBRO: Record<string, string> = {
  transferencia: "Transferencia",
  echeq: "eCheq",
  cheque_cpd: "Cheque de pago diferido",
  cheque: "Cheque al día",
  efectivo: "Efectivo",
  retencion: "Retención",
  otro: "Otro",
};

const digitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

type FacturaCargada = {
  id: string;
  tipo: string;
  puntoVenta: string;
  numero: string;
  fecha: Date;
  total: number;
  clienteId: string;
  viaje: { id: string; origen: string; destino: string } | null;
  aplicaciones: { pagoId: string; monto: number }[];
};

type PagoCargado = {
  id: string;
  fecha: Date;
  monto: number;
  tipo: string;
  nroCheque: string | null;
  clienteId: string | null;
  aplicadoTotal: number;
};

async function cargar() {
  const [clientes, facturas, pagosCliente] = await Promise.all([
    prisma.cliente.findMany({ select: { id: true, nombre: true, empresa: true, cuit: true } }),
    prisma.factura.findMany({
      // Las de homologación son de prueba: no son deuda real.
      where: { movimiento: "emitida", OR: [{ arcaAmbiente: null }, { arcaAmbiente: { not: "homologacion" } }] },
      select: {
        id: true, tipo: true, puntoVenta: true, numero: true, fecha: true, total: true, cuit: true,
        viaje: { select: { id: true, origen: true, destino: true, clienteId: true } },
        pagos: { select: { pagoId: true, montoAplicado: true, pago: { select: { id: true, fecha: true, monto: true, tipo: true, nroCheque: true, clienteId: true } } } },
      },
      orderBy: { fecha: "asc" },
    }),
    prisma.pago.findMany({
      where: { clienteId: { not: null } },
      select: { id: true, fecha: true, monto: true, tipo: true, nroCheque: true, clienteId: true },
    }),
  ]);

  const porCuit = new Map<string, string>();
  for (const c of clientes) {
    const d = digitos(c.cuit);
    if (d.length === 11 && !porCuit.has(d)) porCuit.set(d, c.id);
  }

  // Monto efectivo de cada vínculo (los viejos sin montoAplicado se reparten).
  const pagosLinks = new Map<string, { id: string; monto: number; links: { facturaId: string; montoAplicado: number | null; facturaFecha: Date; facturaTotal: number }[] }>();
  const pagos = new Map<string, PagoCargado>();
  for (const p of pagosCliente) pagos.set(p.id, { ...p, aplicadoTotal: 0 });
  for (const f of facturas) {
    for (const l of f.pagos) {
      const e = pagosLinks.get(l.pagoId) ?? { id: l.pagoId, monto: l.pago.monto, links: [] };
      e.links.push({ facturaId: f.id, montoAplicado: l.montoAplicado, facturaFecha: f.fecha, facturaTotal: f.total });
      pagosLinks.set(l.pagoId, e);
      if (!pagos.has(l.pagoId)) pagos.set(l.pagoId, { ...l.pago, aplicadoTotal: 0 });
    }
  }
  const montos = resolverAplicaciones([...pagosLinks.values()]);

  const facturasCliente: FacturaCargada[] = [];
  let sinCliente = 0;
  for (const f of facturas) {
    const clienteId = f.viaje?.clienteId ?? porCuit.get(digitos(f.cuit));
    const aplicaciones = f.pagos.map((l) => ({ pagoId: l.pagoId, monto: montos.get(`${l.pagoId}:${f.id}`) ?? 0 }));
    for (const a of aplicaciones) {
      const p = pagos.get(a.pagoId);
      if (p) p.aplicadoTotal = r2(p.aplicadoTotal + a.monto);
    }
    if (!clienteId) {
      sinCliente++;
      continue;
    }
    facturasCliente.push({
      id: f.id, tipo: f.tipo, puntoVenta: f.puntoVenta, numero: f.numero, fecha: f.fecha, total: f.total, clienteId,
      viaje: f.viaje ? { id: f.viaje.id, origen: f.viaje.origen, destino: f.viaje.destino } : null,
      aplicaciones,
    });
  }
  return { clientes, facturas: facturasCliente, pagos, sinCliente };
}

export type FilaCuenta = {
  clienteId: string;
  cliente: string;
  cuit: string | null;
  facturado: number;
  aplicado: number;
  saldo: number;
  tramos: Record<Tramo, number>;
  sinAplicar: number; // pagos del cliente que todavía no se aplicaron a ninguna factura
  ultimaFactura: string | null;
};

export async function listarCuentas(hoy = new Date()) {
  const { clientes, facturas, pagos, sinCliente } = await cargar();
  const porCliente = new Map<string, FacturaCargada[]>();
  for (const f of facturas) porCliente.set(f.clienteId, [...(porCliente.get(f.clienteId) ?? []), f]);
  const sinAplicar = new Map<string, number>();
  for (const p of pagos.values()) {
    if (p.clienteId) sinAplicar.set(p.clienteId, r2((sinAplicar.get(p.clienteId) ?? 0) + Math.max(0, p.monto - p.aplicadoTotal)));
  }
  const filas: FilaCuenta[] = [];
  for (const c of clientes) {
    const fs = porCliente.get(c.id) ?? [];
    const sa = sinAplicar.get(c.id) ?? 0;
    if (!fs.length && !sa) continue;
    const cta = calcularCuenta(fs, hoy);
    filas.push({
      clienteId: c.id,
      cliente: clienteLabel(c),
      cuit: c.cuit,
      facturado: cta.facturado,
      aplicado: cta.aplicado,
      saldo: cta.saldo,
      tramos: cta.tramos,
      sinAplicar: sa,
      ultimaFactura: fs.length ? fs[fs.length - 1].fecha.toISOString() : null,
    });
  }
  filas.sort((a, b) => b.saldo - a.saldo);
  const totales = filas.reduce(
    (t, f) => {
      t.saldo += f.saldo;
      for (const k of Object.keys(t.tramos) as Tramo[]) t.tramos[k] += f.tramos[k];
      return t;
    },
    { saldo: 0, tramos: { "0-30": 0, "31-60": 0, "61-90": 0, "+90": 0 } as Record<Tramo, number> }
  );
  return { filas, totales, sinCliente };
}

export type Movimiento = {
  fecha: string;
  tipo: "factura" | "pago";
  id: string;
  descripcion: string;
  debe: number;
  haber: number;
  saldo: number;
  nota?: string;
};

export type FacturaPendiente = PendienteFactura & { comprobante: string; fecha: string; viaje: string | null };

export async function detalleCuenta(clienteId: string, hoy = new Date()) {
  const cliente = await prisma.cliente.findUnique({
    where: { id: clienteId },
    select: { id: true, nombre: true, empresa: true, cuit: true, condicionIva: true, email: true, tel: true },
  });
  if (!cliente) return null;
  const { facturas, pagos } = await cargar();
  const fs = facturas.filter((f) => f.clienteId === clienteId);
  const cta = calcularCuenta(fs, hoy);

  // Lo aplicado por cada pago a facturas de ESTE cliente.
  const aplicadoAca = new Map<string, number>();
  for (const f of fs) for (const a of f.aplicaciones) aplicadoAca.set(a.pagoId, r2((aplicadoAca.get(a.pagoId) ?? 0) + a.monto));
  const pagosCliente = [...pagos.values()].filter((p) => p.clienteId === clienteId || aplicadoAca.has(p.id));

  const crudos: Omit<Movimiento, "saldo">[] = [
    ...fs.map((f) => {
      const imp = importeFirmado(f);
      return {
        fecha: f.fecha.toISOString(),
        tipo: "factura" as const,
        id: f.id,
        descripcion: `${f.tipo} ${f.puntoVenta}-${f.numero}${f.viaje ? ` · ${f.viaje.origen} → ${f.viaje.destino}` : ""}`,
        debe: imp > 0 ? imp : 0,
        haber: imp < 0 ? -imp : 0,
      };
    }),
    ...pagosCliente.map((p) => {
      const ap = aplicadoAca.get(p.id) ?? 0;
      const resto = r2(p.monto - p.aplicadoTotal);
      return {
        fecha: p.fecha.toISOString(),
        tipo: "pago" as const,
        id: p.id,
        descripcion: `Cobro ${TIPOS_COBRO[p.tipo] ?? p.tipo}${p.nroCheque ? ` Nº ${p.nroCheque}` : ""} · ${r2(p.monto).toLocaleString("es-AR")}`,
        debe: 0,
        haber: ap,
        nota: resto > 0.01 && p.clienteId === clienteId ? `${resto.toLocaleString("es-AR")} sin aplicar a facturas` : undefined,
      };
    }),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.tipo === b.tipo ? 0 : a.tipo === "factura" ? -1 : 1));

  let saldo = 0;
  const movimientos: Movimiento[] = crudos.map((m) => {
    saldo = r2(saldo + m.debe - m.haber);
    return { ...m, saldo };
  });

  const porId = new Map(fs.map((f) => [f.id, f]));
  const pendientes: FacturaPendiente[] = cta.pendientes
    .filter((p) => p.pendiente > 0.01)
    .map((p) => {
      const f = porId.get(p.id)!;
      return {
        ...p,
        comprobante: `${f.tipo} ${f.puntoVenta}-${f.numero}`,
        fecha: f.fecha.toISOString(),
        viaje: f.viaje ? `${f.viaje.origen} → ${f.viaje.destino}` : null,
      };
    });

  const sinAplicar = r2(
    pagosCliente.filter((p) => p.clienteId === clienteId).reduce((s, p) => s + Math.max(0, p.monto - p.aplicadoTotal), 0)
  );
  return {
    cliente: { ...cliente, label: clienteLabel(cliente) },
    resumen: { facturado: cta.facturado, aplicado: cta.aplicado, saldo: cta.saldo, tramos: cta.tramos, sinAplicar },
    movimientos,
    pendientes,
  };
}

export type NuevoCobro = {
  clienteId: string;
  fecha: Date;
  monto: number;
  tipo: string;
  nroCheque: string | null;
  fechaAcreditacion: Date | null;
  notas: string | null;
  aplicaciones: { facturaId: string; monto: number }[];
};

export async function registrarCobro(c: NuevoCobro) {
  const pago = await prisma.$transaction(async (tx) => {
    // Un cobro por cliente a la vez: el lock se libera al terminar la transacción. Recién con el lock
    // tomado se leen los pendientes, así dos envíos simultáneos no pueden sobreaplicar la misma factura.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"cobro:" + c.clienteId}))`;
    const det = await detalleCuenta(c.clienteId);
    if (!det) throw new Error("Cliente no encontrado.");
    const pendientes = new Map(det.pendientes.map((p) => [p.id, p.pendiente]));
    const v = validarAplicaciones(c.monto, c.aplicaciones, pendientes);
    if ("error" in v) throw new Error(v.error);

    const pago = await tx.pago.create({
      data: {
        fecha: c.fecha,
        fechaAcreditacion: c.fechaAcreditacion,
        monto: r2(c.monto),
        tipo: c.tipo,
        nroCheque: c.nroCheque,
        clienteId: c.clienteId,
        emisorCuit: det.cliente.cuit,
        emisorNombre: det.cliente.label.slice(0, 200),
        concepto: "Cobranza cuenta corriente",
        notas: c.notas,
      },
    });
    if (v.aplicaciones.length) {
      await tx.pagoFactura.createMany({
        data: v.aplicaciones.map((a) => ({ pagoId: pago.id, facturaId: a.facturaId, montoAplicado: a.monto })),
      });
    }
    // Facturas que quedan saldadas: estado "cobrada" y su viaje pasa a COBRADO (nunca retrocede).
    const saldadas = v.aplicaciones.filter((a) => (pendientes.get(a.facturaId) ?? 0) - a.monto <= 0.01).map((a) => a.facturaId);
    if (saldadas.length) {
      await tx.factura.updateMany({ where: { id: { in: saldadas } }, data: { estado: "cobrada" } });
      const viajes = await tx.factura.findMany({ where: { id: { in: saldadas }, viajeId: { not: null } }, select: { viajeId: true } });
      // Una factura adjuntada a mano puede cubrir varios viajes (puente FacturaViaje, ver /admin/facturar).
      const cubiertos = await tx.facturaViaje.findMany({ where: { facturaId: { in: saldadas } }, select: { viajeId: true } });
      const ids = [...new Set([...viajes.map((x) => x.viajeId!), ...cubiertos.map((x) => x.viajeId)])].filter(Boolean);
      if (ids.length) await tx.viaje.updateMany({ where: { id: { in: ids }, estado: "FACTURADO" }, data: { estado: "COBRADO" } });
    }
    return { pago, aplicado: r2(v.aplicaciones.reduce((s, a) => s + a.monto, 0)) };
  }, { timeout: 20_000 });
  return { pagoId: pago.pago.id, aplicado: pago.aplicado };
}
