import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { ErrorValidacion } from "@/lib/tarifas-calculo";
import { validarCotizacion } from "@/lib/presupuestos";

/** Guarda la cotización (precio) sin confirmar. Marca respondidoAt la primera vez. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const cot = validarCotizacion(body ?? {});
    const v = await prisma.viaje.findUnique({ where: { id }, select: { estado: true, respondidoAt: true } });
    if (!v) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    if (v.estado !== "PRESUPUESTO") {
      return NextResponse.json({ error: "Este presupuesto ya fue confirmado o descartado" }, { status: 409 });
    }
    // Solo si sigue siendo presupuesto: si alguien lo confirmó en el medio, no se pisa el precio.
    const r = await prisma.viaje.updateMany({
      where: { id, estado: "PRESUPUESTO" },
      data: {
        precio: cot.precio,
        precioConIva: cot.precioConIva,
        ...(cot.tipoContenedor !== undefined && { tipoContenedor: cot.tipoContenedor }),
        ...(!v.respondidoAt && { respondidoAt: new Date() }),
      },
    });
    if (r.count === 0) {
      return NextResponse.json({ error: "Este presupuesto ya fue confirmado o descartado" }, { status: 409 });
    }
    const viaje = await prisma.viaje.findUnique({
      where: { id },
      select: { id: true, precio: true, precioConIva: true, respondidoAt: true },
    });
    return NextResponse.json(viaje);
  } catch (e) {
    if (e instanceof ErrorValidacion || e instanceof SyntaxError) {
      return NextResponse.json({ error: e instanceof ErrorValidacion ? e.message : "Datos inválidos" }, { status: 400 });
    }
    throw e;
  }
}
