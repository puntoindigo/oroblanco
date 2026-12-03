import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { descripcionGasto, TIPO_GASTO_DE, validarEntradaMantenimiento } from "@/lib/mantenimiento-calculo";

type Params = { params: Promise<{ id: string }> };
const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

/** Edición completa (el form manda todos los campos). Si tiene gasto vinculado lo mantiene sincronizado. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });

  const body = await req.json().catch(() => null);
  const v = validarEntradaMantenimiento(body);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const e = v.ok;

  const actual = await prisma.mantenimiento.findUnique({
    where: { id },
    select: {
      id: true,
      gastoId: true,
      gasto: { select: { fecha: true, descripcion: true, monto: true, tipo: true, vehiculoId: true, factura: { select: { id: true } } } },
    },
  });
  if (!actual) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (actual.gastoId && !(e.costo != null && e.costo > 0)) {
    return NextResponse.json({ error: "Tiene un gasto vinculado: el costo es obligatorio" }, { status: 400 });
  }
  const vehiculo = await prisma.vehiculo.findUnique({ where: { id: e.vehiculoId }, select: { kmActual: true } });
  if (!vehiculo) return NextResponse.json({ error: "Camión no encontrado" }, { status: 404 });

  const datosGasto = {
    fecha: e.fecha,
    descripcion: descripcionGasto(e.tipo, e.proveedor),
    monto: e.costo ?? 0,
    tipo: TIPO_GASTO_DE[e.tipo],
    vehiculoId: e.vehiculoId,
  };
  // Gasto conciliado con una factura recibida: no se pisa. Si la edición no cambia nada del gasto
  // (p. ej. solo notas o próximo service) se guarda el mantenimiento sin tocarlo; si lo cambia, 409.
  const gastoConciliado = !!actual.gasto?.factura;
  if (gastoConciliado && actual.gasto) {
    const g = actual.gasto;
    const cambia =
      g.fecha.getTime() !== datosGasto.fecha.getTime() ||
      g.descripcion !== datosGasto.descripcion ||
      g.monto !== datosGasto.monto ||
      g.tipo !== datosGasto.tipo ||
      g.vehiculoId !== datosGasto.vehiculoId;
    if (cambia) {
      return NextResponse.json(
        {
          error:
            "El gasto vinculado está conciliado con una factura recibida: no se pueden cambiar fecha, tipo, proveedor, costo ni camión. Desconcilialo primero.",
        },
        { status: 409 }
      );
    }
  }

  const actualizado = await prisma.$transaction(async (tx) => {
    let gastoId = actual.gastoId;
    if (gastoId) {
      if (!gastoConciliado) await tx.gasto.update({ where: { id: gastoId }, data: datosGasto });
    } else if (e.registrarGasto) {
      gastoId = (await tx.gasto.create({ data: datosGasto })).id;
    }
    const m = await tx.mantenimiento.update({
      where: { id },
      data: {
        vehiculoId: e.vehiculoId,
        fecha: e.fecha,
        tipo: e.tipo,
        km: e.km,
        costo: e.costo,
        proveedor: e.proveedor,
        notas: e.notas,
        proximoKm: e.proximoKm,
        proximaFecha: e.proximaFecha,
        gastoId,
      },
    });
    if (e.km != null && (vehiculo.kmActual == null || e.km > vehiculo.kmActual)) {
      await tx.vehiculo.update({ where: { id: e.vehiculoId }, data: { kmActual: e.km } });
    }
    return m;
  });
  return NextResponse.json(actualizado);
}

/** Borra el mantenimiento. Con ?borrarGasto=1 borra también el gasto vinculado. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });
  const borrarGasto = req.nextUrl.searchParams.get("borrarGasto") === "1";

  const actual = await prisma.mantenimiento.findUnique({
    where: { id },
    select: { gastoId: true, gasto: { select: { factura: { select: { id: true } } } } },
  });
  if (!actual) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (borrarGasto && actual.gasto?.factura) {
    return NextResponse.json(
      {
        error:
          "El gasto vinculado está conciliado con una factura recibida: no se puede borrar. Borrá el mantenimiento conservando el gasto, o desconcilialo primero.",
      },
      { status: 409 }
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.mantenimiento.delete({ where: { id } });
    if (borrarGasto && actual.gastoId) await tx.gasto.delete({ where: { id: actual.gastoId } });
  });
  return NextResponse.json({ ok: true });
}
