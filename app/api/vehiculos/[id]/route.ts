import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { parseKm } from "@/lib/mantenimiento-calculo";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const body = await req.json();

  const { patente, marca, modelo, anio, tipo, motor, chasis, ciaSeguro, activo, kmActual } = body;
  const data: Record<string, unknown> = {};
  if (patente !== undefined) data.patente = patente.toUpperCase().replace(/\s/g, "");
  if (marca !== undefined) data.marca = marca;
  if (modelo !== undefined) data.modelo = modelo;
  if (anio !== undefined) data.anio = anio ? parseInt(anio) : null;
  if (tipo !== undefined) data.tipo = tipo;
  if (motor !== undefined) data.motor = motor || null;
  if (chasis !== undefined) data.chasis = chasis || null;
  if (ciaSeguro !== undefined) data.ciaSeguro = ciaSeguro || null;
  if (activo !== undefined) data.activo = activo;
  if (kmActual !== undefined) {
    const km = parseKm(kmActual);
    if (km === undefined) return NextResponse.json({ error: "Km actual inválido (entero positivo)" }, { status: 400 });
    data.kmActual = km;
  }

  try {
    const updated = await prisma.vehiculo.update({ where: { id }, data });
    return NextResponse.json(updated);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2002") return NextResponse.json({ error: "Ya existe otro vehículo con esa patente" }, { status: 409 });
    if (code === "P2025") return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    throw e;
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  try {
    await prisma.vehiculo.delete({ where: { id } });
  } catch (e) {
    if ((e as { code?: string }).code === "P2003") {
      return NextResponse.json(
        { error: "El camión tiene historial de mantenimiento: desactivalo en lugar de borrarlo." },
        { status: 409 }
      );
    }
    throw e;
  }
  return NextResponse.json({ ok: true });
}
