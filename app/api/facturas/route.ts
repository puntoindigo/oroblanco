import { soloDigitosCuit } from "@/lib/comprobantes-arca";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const mes = searchParams.get("mes"); // "2026-11" format
  const movimiento = searchParams.get("movimiento");

  let fechaDesde: Date | undefined;
  let fechaHasta: Date | undefined;
  if (mes) {
    const [y, m] = mes.split("-").map(Number);
    fechaDesde = new Date(y, m - 1, 1);
    fechaHasta = new Date(y, m, 0, 23, 59, 59);
  }

  const facturas = await prisma.factura.findMany({
    where: {
      ...(fechaDesde && { fecha: { gte: fechaDesde, lte: fechaHasta } }),
      ...(movimiento && { movimiento }),
    },
    include: {
      viaje: { select: { origen: true, destino: true, cliente: true } },
      pagos: { include: { pago: { select: { id: true, monto: true, nroCheque: true, fechaAcreditacion: true } } } },
    },
    orderBy: { fecha: "desc" },
  });

  // Nombre a mostrar: el de la empresa/fantasía del cliente con ese CUIT (la razón social queda para lo fiscal).
  const clientes = await prisma.cliente.findMany({ where: { cuit: { not: null }, empresa: { not: null } }, select: { cuit: true, empresa: true } });
  const porCuit = new Map(clientes.filter((c) => c.empresa?.trim()).map((c) => [soloDigitosCuit(c.cuit!), c.empresa!.trim()]));
  return NextResponse.json(facturas.map((f) => ({ ...f, nombreCliente: porCuit.get(soloDigitosCuit(f.cuit)) ?? null })));
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json();
  const { movimiento, tipo, puntoVenta, numero, fecha, cuit, razonSocial, montoNeto, iva, otrosTributos, total, viajeId } = body;

  const mov = movimiento === "recibida" ? "recibida" : "emitida";
  const cuitNorm = soloDigitosCuit(cuit).slice(0, 11);
  if (mov === "emitida") {
    const existe = await prisma.factura.findFirst({
      where: { movimiento: "emitida", tipo, puntoVenta, numero },
      select: { id: true },
    });
    if (existe) {
      return NextResponse.json({ error: "Ese comprobante emitido ya está cargado." }, { status: 409 });
    }
  }

  const f = await prisma.factura.create({
    data: {
      movimiento: mov,
      tipo,
      puntoVenta,
      numero,
      fecha: new Date(fecha),
      cuit: cuitNorm,
      razonSocial,
      montoNeto: parseFloat(montoNeto ?? 0),
      iva: parseFloat(iva ?? 0),
      otrosTributos: parseFloat(otrosTributos ?? 0),
      total: parseFloat(total),
      viajeId: viajeId || null,
    },
  });
  return NextResponse.json(f);
}
