import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { parseKm } from "@/lib/mantenimiento-calculo";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const vehiculos = await prisma.vehiculo.findMany({ orderBy: { createdAt: "desc" } });
  return NextResponse.json(vehiculos);
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { patente, marca, modelo, anio, tipo, motor, chasis, ciaSeguro, kmActual } = await req.json();
  if (!patente || !marca || !modelo) {
    return NextResponse.json({ error: "Faltan campos obligatorios" }, { status: 400 });
  }
  const km = parseKm(kmActual);
  if (km === undefined) return NextResponse.json({ error: "Km actual inválido (entero positivo)" }, { status: 400 });

  const v = await prisma.vehiculo.create({
    data: {
      patente: patente.toUpperCase().replace(/\s/g, ""),
      marca,
      modelo,
      anio: anio ? parseInt(anio) : null,
      tipo: tipo || "Camión",
      motor: motor || null,
      chasis: chasis || null,
      ciaSeguro: ciaSeguro || null,
      kmActual: km,
    },
  });
  return NextResponse.json(v, { status: 201 });
}
