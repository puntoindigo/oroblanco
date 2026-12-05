import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { borrarArchivoBlob } from "@/lib/eir";
import { INCLUDE_GASTO_LISTA, INCLUDE_VINCULOS_GASTO, motivoBloqueoGasto, validarCambiosGasto } from "@/lib/gastos";

type Params = { params: Promise<{ id: string }> };
const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

/**
 * Devuelve la respuesta de error si el gasto no existe (404) o está vinculado a una liquidación,
 * mantenimiento, factura o adelanto ya descontado (409); null si se puede tocar.
 */
async function chequearEditable(id: string, accion: "editar" | "borrar") {
  const g = await prisma.gasto.findUnique({ where: { id }, include: INCLUDE_VINCULOS_GASTO });
  if (!g) return NextResponse.json({ error: "Gasto no encontrado" }, { status: 404 });
  const motivo = motivoBloqueoGasto(g);
  if (motivo) {
    return NextResponse.json(
      { error: `No se puede ${accion} este gasto: ${motivo.charAt(0).toLowerCase()}${motivo.slice(1)}. Modificalo desde ese registro.` },
      { status: 409 }
    );
  }
  return null;
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });
  const bloqueo = await chequearEditable(id, "editar");
  if (bloqueo) return bloqueo;

  const v = validarCambiosGasto(await req.json().catch(() => null));
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const data = v.ok;

  // Las FK se chequean antes para devolver un 404 claro en vez de un 500 de Prisma.
  if (data.empleadoId) {
    const emp = await prisma.empleado.findUnique({ where: { id: data.empleadoId }, select: { id: true } });
    if (!emp) return NextResponse.json({ error: "Empleado no encontrado" }, { status: 404 });
  }
  if (data.vehiculoId) {
    const veh = await prisma.vehiculo.findUnique({ where: { id: data.vehiculoId }, select: { id: true } });
    if (!veh) return NextResponse.json({ error: "Vehículo no encontrado" }, { status: 404 });
  }
  if (data.viajeId) {
    const via = await prisma.viaje.findUnique({ where: { id: data.viajeId }, select: { id: true } });
    if (!via) return NextResponse.json({ error: "Viaje no encontrado" }, { status: 404 });
  }

  // El where repite las condiciones de "libre" para que una vinculación concurrente no se pise.
  const upd = await prisma.gasto.updateMany({
    where: { id, liquidacion: null, mantenimiento: null, factura: null, liquidacionAdelantoId: null },
    data,
  });
  if (upd.count !== 1) return NextResponse.json({ error: "El gasto se vinculó a otro registro" }, { status: 409 });
  return NextResponse.json(await prisma.gasto.findUnique({ where: { id }, include: INCLUDE_GASTO_LISTA }));
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });
  const bloqueo = await chequearEditable(id, "borrar");
  if (bloqueo) return bloqueo;

  const previo = await prisma.gasto.findUnique({ where: { id }, select: { comprobanteUrl: true } });
  const del = await prisma.gasto.deleteMany({
    where: { id, liquidacion: null, mantenimiento: null, factura: null, liquidacionAdelantoId: null },
  });
  if (del.count !== 1) return NextResponse.json({ error: "El gasto se vinculó a otro registro" }, { status: 409 });
  if (previo?.comprobanteUrl) await borrarArchivoBlob(previo.comprobanteUrl, "gastos");
  return NextResponse.json({ ok: true });
}
