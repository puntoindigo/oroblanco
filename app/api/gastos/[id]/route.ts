import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { INCLUDE_VINCULOS_GASTO, motivoBloqueoGasto } from "@/lib/gastos";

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

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Body inválido" }, { status: 400 });
  if (body.empleadoId && (typeof body.empleadoId !== "string" || !ID_RE.test(body.empleadoId))) {
    return NextResponse.json({ error: "Empleado inválido" }, { status: 400 });
  }

  // El where repite las condiciones de "libre" para que una vinculación concurrente no se pise.
  const upd = await prisma.gasto.updateMany({
    where: { id, liquidacion: null, mantenimiento: null, factura: null, liquidacionAdelantoId: null },
    data: {
      ...(body.fecha && { fecha: new Date(body.fecha) }),
      ...(body.descripcion && { descripcion: body.descripcion }),
      ...(body.monto !== undefined && { monto: parseFloat(body.monto) }),
      ...(body.tipo && { tipo: body.tipo }),
      ...(body.nroComprobante !== undefined && { nroComprobante: body.nroComprobante || null }),
      ...(body.vehiculoId !== undefined && { vehiculoId: body.vehiculoId || null }),
      ...(body.viajeId !== undefined && { viajeId: body.viajeId || null }),
      ...(body.empleadoId !== undefined && { empleadoId: body.empleadoId || null }),
    },
  });
  if (upd.count !== 1) return NextResponse.json({ error: "El gasto se vinculó a otro registro" }, { status: 409 });
  return NextResponse.json(await prisma.gasto.findUnique({ where: { id } }));
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });
  const bloqueo = await chequearEditable(id, "borrar");
  if (bloqueo) return bloqueo;

  const del = await prisma.gasto.deleteMany({
    where: { id, liquidacion: null, mantenimiento: null, factura: null, liquidacionAdelantoId: null },
  });
  if (del.count !== 1) return NextResponse.json({ error: "El gasto se vinculó a otro registro" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
