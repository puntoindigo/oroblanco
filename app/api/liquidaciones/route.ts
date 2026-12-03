import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { validarEntradaLiquidacion } from "@/lib/liquidacion-calculo";
import { crearLiquidacion, ErrorLiquidacion } from "@/lib/liquidaciones";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const empleadoId = req.nextUrl.searchParams.get("empleadoId");
  if (empleadoId && !/^[a-zA-Z0-9_-]{1,64}$/.test(empleadoId)) {
    return NextResponse.json({ error: "empleadoId inválido" }, { status: 400 });
  }
  const items = await prisma.liquidacion.findMany({
    where: empleadoId ? { empleadoId } : undefined,
    include: { empleado: { select: { nombre: true, apellido: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  return NextResponse.json(items);
}

/** Crea una liquidación en borrador. Los montos se calculan acá a partir de los viajes en la base. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const v = validarEntradaLiquidacion(body);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });

  try {
    const liq = await crearLiquidacion(v.ok);
    return NextResponse.json(liq, { status: 201 });
  } catch (err) {
    if (err instanceof ErrorLiquidacion) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[liquidaciones] error al crear", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "No se pudo guardar la liquidación" }, { status: 500 });
  }
}
