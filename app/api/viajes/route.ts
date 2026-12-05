import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { datosAltaViaje } from "@/lib/viajes-alta";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json();
  const viaje = await prisma.viaje.create({ data: datosAltaViaje(body) });

  return NextResponse.json(viaje);
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const estado = searchParams.get("estado");

  const viajes = await prisma.viaje.findMany({
    where: { archivado: false, ...(estado ? { estado: estado as never } : {}) },
    include: { vehiculo: { select: { patente: true, marca: true, modelo: true } } },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(viajes);
}
