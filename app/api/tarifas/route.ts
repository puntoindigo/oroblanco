import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { ErrorValidacion, validarTarifa } from "@/lib/tarifas-calculo";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tarifas = await prisma.tarifa.findMany({
    orderBy: [{ activo: "desc" }, { origen: "asc" }, { destino: "asc" }, { vigenteDesde: "desc" }],
  });
  return NextResponse.json(tarifas);
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const data = validarTarifa(await req.json());
    const tarifa = await prisma.tarifa.create({ data });
    return NextResponse.json(tarifa);
  } catch (e) {
    if (e instanceof ErrorValidacion || e instanceof SyntaxError) {
      return NextResponse.json({ error: e instanceof ErrorValidacion ? e.message : "Datos inválidos" }, { status: 400 });
    }
    throw e;
  }
}
