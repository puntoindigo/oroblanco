import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { esUrlBlob } from "@/lib/eir";
import { INCLUDE_GASTO_LISTA, validarCambiosGasto } from "@/lib/gastos";
import { normalizarCuit } from "@/lib/gastos-ocr";
import { conciliarGastoConRecibida } from "@/lib/gasto-ticket";

/**
 * POST /api/gastos/ticket — guarda el gasto confirmado desde la foto del ticket:
 * { fecha (AAAA-MM-DD), descripcion, monto, tipo, nroComprobante?, vehiculoId?, empleadoId?, proveedorCuit?, comprobanteUrl? }.
 * Si el CUIT y el comprobante coinciden con una factura recibida de ARCA, la concilia.
 */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const v = validarCambiosGasto(body);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const d = v.ok;
  if (!d.fecha || !d.descripcion || !d.monto) {
    return NextResponse.json({ error: "Faltan fecha, descripción o monto" }, { status: 400 });
  }

  let proveedorCuit: string | null = null;
  if (body?.proveedorCuit) {
    proveedorCuit = normalizarCuit(body.proveedorCuit);
    if (!proveedorCuit) return NextResponse.json({ error: "CUIT del proveedor inválido" }, { status: 400 });
  }
  let comprobanteUrl: string | null = null;
  if (body?.comprobanteUrl) {
    if (!esUrlBlob(body.comprobanteUrl, "gastos")) return NextResponse.json({ error: "Foto inválida" }, { status: 400 });
    comprobanteUrl = body.comprobanteUrl;
  }
  // Las FK se chequean antes para devolver un 404 claro en vez de un 500 de Prisma.
  const [veh, emp, viaje] = await Promise.all([
    d.vehiculoId ? prisma.vehiculo.findUnique({ where: { id: d.vehiculoId }, select: { id: true } }) : true,
    d.empleadoId ? prisma.empleado.findUnique({ where: { id: d.empleadoId }, select: { id: true } }) : true,
    d.viajeId ? prisma.viaje.findUnique({ where: { id: d.viajeId }, select: { id: true } }) : true,
  ]);
  if (!veh) return NextResponse.json({ error: "Vehículo no encontrado" }, { status: 404 });
  if (!emp) return NextResponse.json({ error: "Empleado no encontrado" }, { status: 404 });
  if (!viaje) return NextResponse.json({ error: "Viaje no encontrado" }, { status: 404 });

  const g = await prisma.gasto.create({
    data: {
      fecha: d.fecha,
      descripcion: d.descripcion,
      monto: d.monto,
      tipo: d.tipo ?? "OTRO",
      nroComprobante: d.nroComprobante ?? null,
      vehiculoId: d.vehiculoId ?? null,
      empleadoId: d.empleadoId ?? null,
      viajeId: d.viajeId ?? null,
      proveedorCuit,
      comprobanteUrl,
    },
    select: { id: true },
  });
  const factura = await conciliarGastoConRecibida(g.id);
  const gasto = await prisma.gasto.findUnique({ where: { id: g.id }, include: INCLUDE_GASTO_LISTA });
  return NextResponse.json({ gasto, factura });
}
