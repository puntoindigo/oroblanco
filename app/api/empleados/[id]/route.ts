import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { datosCobro } from "@/lib/cuenta-bancaria";
import { invalidarSeguros } from "@/lib/seguros-cache";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const body = await req.json();

  const { nombre, apellido, cuit, categoria, fechaIngreso, fechaBaja, activo, vehiculoId, acopladoId } = body;
  const data: Record<string, unknown> = {};
  if (nombre !== undefined) data.nombre = nombre;
  if (apellido !== undefined) data.apellido = apellido ?? null;
  if (cuit !== undefined) data.cuit = cuit ?? null;
  if (categoria !== undefined) data.categoria = categoria ?? null;
  if (activo !== undefined) data.activo = activo;
  if (fechaIngreso !== undefined) data.fechaIngreso = fechaIngreso ? new Date(fechaIngreso) : null;
  if (fechaBaja !== undefined) data.fechaBaja = fechaBaja ? new Date(fechaBaja) : null;
  const cobro = datosCobro(body);
  if (cobro.error) return NextResponse.json({ error: cobro.error }, { status: 400 });
  Object.assign(data, cobro.data);
  if (vehiculoId !== undefined) {
    if (vehiculoId !== null && typeof vehiculoId !== "string") return NextResponse.json({ error: "Vehículo inválido" }, { status: 400 });
    data.vehiculoId = vehiculoId || null;
  }
  if (acopladoId !== undefined) {
    if (acopladoId !== null && typeof acopladoId !== "string") return NextResponse.json({ error: "Semi/acoplado inválido" }, { status: 400 });
    data.acopladoId = acopladoId || null;
  }

  try {
    const emp = await prisma.empleado.update({ where: { id }, data });
    invalidarSeguros();
    return NextResponse.json(emp);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2003") return NextResponse.json({ error: "El vehículo elegido no existe" }, { status: 400 });
    if (code === "P2025") return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    throw e;
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  try {
    await prisma.empleado.delete({ where: { id } });
  } catch (e) {
    if ((e as { code?: string }).code === "P2003") {
      return NextResponse.json(
        { error: "El empleado tiene liquidaciones registradas: desactivalo en lugar de borrarlo." },
        { status: 409 }
      );
    }
    throw e;
  }
  invalidarSeguros();
  return NextResponse.json({ ok: true });
}
