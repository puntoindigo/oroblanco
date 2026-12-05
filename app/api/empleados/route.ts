import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { datosCobro } from "@/lib/cuenta-bancaria";
import { invalidarSeguros } from "@/lib/seguros-cache";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const empleados = await prisma.empleado.findMany({ orderBy: { apellido: "asc" } });
  return NextResponse.json(empleados);
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = await req.json();
  const { nombre, apellido, legajo, cuit, cct, categoria, fechaIngreso, fechaBaja, vehiculoId, acopladoId } = body;
  if (!nombre) return NextResponse.json({ error: "Nombre requerido" }, { status: 400 });
  const cobro = datosCobro(body);
  if (cobro.error) return NextResponse.json({ error: cobro.error }, { status: 400 });
  if (vehiculoId != null && typeof vehiculoId !== "string") return NextResponse.json({ error: "Vehículo inválido" }, { status: 400 });
  if (acopladoId != null && typeof acopladoId !== "string") return NextResponse.json({ error: "Semi/acoplado inválido" }, { status: 400 });
  for (const id of [vehiculoId, acopladoId]) {
    if (id && !(await prisma.vehiculo.findUnique({ where: { id }, select: { id: true } }))) {
      return NextResponse.json({ error: "El vehículo elegido no existe" }, { status: 400 });
    }
  }
  const emp = await prisma.empleado.create({
    data: {
      nombre,
      apellido: apellido ?? null,
      legajo: legajo || null,
      cuit: cuit || null,
      cct: cct || null,
      categoria: categoria || null,
      fechaIngreso: fechaIngreso ? new Date(fechaIngreso) : null,
      fechaBaja: fechaBaja ? new Date(fechaBaja) : null,
      vehiculoId: vehiculoId || null,
      acopladoId: acopladoId || null,
      ...cobro.data,
    },
  });
  invalidarSeguros();
  return NextResponse.json(emp, { status: 201 });
}
