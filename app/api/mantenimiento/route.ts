import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { descripcionGasto, TIPO_GASTO_DE, validarEntradaMantenimiento } from "@/lib/mantenimiento-calculo";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const vehiculoId = req.nextUrl.searchParams.get("vehiculoId");
  if (vehiculoId && !/^[a-zA-Z0-9_-]{1,64}$/.test(vehiculoId)) {
    return NextResponse.json({ error: "vehiculoId inválido" }, { status: 400 });
  }
  const items = await prisma.mantenimiento.findMany({
    where: vehiculoId ? { vehiculoId } : undefined,
    include: { vehiculo: { select: { patente: true } } },
    orderBy: { fecha: "desc" },
    take: 1000,
  });
  return NextResponse.json(items);
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const v = validarEntradaMantenimiento(body);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const e = v.ok;

  const vehiculo = await prisma.vehiculo.findUnique({ where: { id: e.vehiculoId }, select: { id: true, kmActual: true } });
  if (!vehiculo) return NextResponse.json({ error: "Camión no encontrado" }, { status: 404 });

  const creado = await prisma.$transaction(async (tx) => {
    let gastoId: string | null = null;
    if (e.registrarGasto && e.costo != null) {
      const g = await tx.gasto.create({
        data: {
          fecha: e.fecha,
          descripcion: descripcionGasto(e.tipo, e.proveedor),
          monto: e.costo,
          tipo: TIPO_GASTO_DE[e.tipo],
          vehiculoId: e.vehiculoId,
        },
      });
      gastoId = g.id;
    }
    const m = await tx.mantenimiento.create({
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
  return NextResponse.json(creado, { status: 201 });
}
