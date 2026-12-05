import { parseFechaDoc } from "@/lib/vencimientos";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { parseKm } from "@/lib/mantenimiento-calculo";
import { ESTADOS_TPR } from "@/lib/constants";
import { invalidarSeguros } from "@/lib/seguros-cache";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const vehiculos = await prisma.vehiculo.findMany({ orderBy: { createdAt: "desc" } });
  return NextResponse.json(vehiculos);
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { patente, marca, modelo, anio, tipo, motor, chasis, ciaSeguro, kmActual, tpr, telepase, telepaseAlta } = await req.json();
  if (tpr && !ESTADOS_TPR[tpr]) return NextResponse.json({ error: "Estado TPR inválido" }, { status: 400 });
  if (!patente || !marca || !modelo) {
    return NextResponse.json({ error: "Faltan campos obligatorios" }, { status: 400 });
  }
  const km = parseKm(kmActual);
  if (km === undefined) return NextResponse.json({ error: "Km actual inválido (entero positivo)" }, { status: 400 });

  const fechaAlta = parseFechaDoc(telepaseAlta);
  if (fechaAlta === "invalida") return NextResponse.json({ error: "Fecha de alta del TelePASE inválida" }, { status: 400 });
  const patenteN = String(patente).toUpperCase().replace(/\s/g, "");
  const existente = await prisma.vehiculo.findUnique({ where: { patente: patenteN }, select: { id: true, activo: true } });
  if (existente) {
    return NextResponse.json(
      { error: `Ya existe un vehículo con patente ${patenteN}${existente.activo ? "" : " (está inactivo: reactivalo desde la lista)"}`, id: existente.id },
      { status: 409 }
    );
  }
  const v = await prisma.vehiculo.create({
    data: {
      patente: patenteN,
      marca,
      modelo,
      anio: anio ? parseInt(anio) : null,
      tipo: tipo || "Camión",
      motor: motor || null,
      chasis: chasis || null,
      ciaSeguro: ciaSeguro || null,
      kmActual: km,
      tpr: tpr || null,
      telepase: String(telepase ?? "").trim().slice(0, 40) || null,
      telepaseAlta: fechaAlta,
    },
  });
  invalidarSeguros();
  return NextResponse.json(v, { status: 201 });
}
