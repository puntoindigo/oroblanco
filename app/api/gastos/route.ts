import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { INCLUDE_GASTO_LISTA } from "@/lib/gastos";

const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const gastos = await prisma.gasto.findMany({
    include: INCLUDE_GASTO_LISTA,
    orderBy: { fecha: "desc" },
  });
  return NextResponse.json(gastos);
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { fecha, descripcion, monto, tipo, nroComprobante, vehiculoId, viajeId, empleadoId } = await req.json();
  if (!fecha || !descripcion || !monto) {
    return NextResponse.json({ error: "Faltan campos" }, { status: 400 });
  }
  if (empleadoId) {
    if (typeof empleadoId !== "string" || !ID_RE.test(empleadoId)) {
      return NextResponse.json({ error: "Empleado inválido" }, { status: 400 });
    }
    const emp = await prisma.empleado.findUnique({ where: { id: empleadoId }, select: { id: true } });
    if (!emp) return NextResponse.json({ error: "Empleado no encontrado" }, { status: 404 });
  }

  const g = await prisma.gasto.create({
    data: {
      fecha: new Date(fecha),
      descripcion,
      monto: parseFloat(monto),
      tipo: tipo || "OTRO",
      nroComprobante: nroComprobante || null,
      vehiculoId: vehiculoId || null,
      viajeId: viajeId || null,
      empleadoId: empleadoId || null,
    },
    include: INCLUDE_GASTO_LISTA,
  });
  return NextResponse.json(g);
}
