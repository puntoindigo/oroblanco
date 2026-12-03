import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { ErrorValidacion, validarTarifa } from "@/lib/tarifas-calculo";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const existe = await prisma.tarifa.findUnique({ where: { id }, select: { id: true } });
  if (!existe) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  try {
    const body = (await req.json()) as Record<string, unknown>;
    // Solo cambiar "activo" (botón activar/desactivar) sin revalidar todo.
    if (body && Object.keys(body).length === 1 && "activo" in body) {
      const tarifa = await prisma.tarifa.update({ where: { id }, data: { activo: body.activo === true } });
      return NextResponse.json(tarifa);
    }
    const data = validarTarifa(body);
    const tarifa = await prisma.tarifa.update({ where: { id }, data });
    return NextResponse.json(tarifa);
  } catch (e) {
    if (e instanceof ErrorValidacion || e instanceof SyntaxError) {
      return NextResponse.json({ error: e instanceof ErrorValidacion ? e.message : "Datos inválidos" }, { status: 400 });
    }
    throw e;
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  // Las tarifas no tienen relaciones: el precio ya cotizado queda guardado en el viaje.
  const r = await prisma.tarifa.deleteMany({ where: { id } });
  if (!r.count) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
