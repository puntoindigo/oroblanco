import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { esUrlBlob } from "@/lib/eir";
import { completarVgmViaje, dataPesadaDesdeBody } from "@/lib/pesada";
import { vincularVehiculo } from "@/lib/vinculos";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  const data = dataPesadaDesdeBody(body);
  if (!data.fecha) return NextResponse.json({ error: "Falta la fecha" }, { status: 400 });
  if (data.pesoBruto == null && data.pesoNeto == null) {
    return NextResponse.json({ error: "Falta el peso (bruto o neto)" }, { status: 400 });
  }
  if (!data.vehiculoId) data.vehiculoId = await vincularVehiculo(data.camionPatente as string | null);
  const archivoUrl = esUrlBlob(body.archivoUrl, "pesadas") ? body.archivoUrl : null;

  try {
    const ticket = await prisma.ticketPesada.create({
      data: {
        ...(data as Prisma.TicketPesadaUncheckedCreateInput),
        fecha: data.fecha as Date,
        archivoUrl,
        ocrRaw: body.ocrRaw && typeof body.ocrRaw === "object" ? (body.ocrRaw as Prisma.InputJsonValue) : undefined,
        origen: "admin",
        revisado: true,
      },
    });
    await completarVgmViaje(ticket.viajeId, ticket.pesoBruto);
    return NextResponse.json(ticket);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") return NextResponse.json({ error: "Ya existe un ticket con ese número" }, { status: 409 });
      if (e.code === "P2003") return NextResponse.json({ error: "El viaje o vehículo no existe" }, { status: 400 });
    }
    throw e;
  }
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const viajeId = searchParams.get("viajeId");
  const revisado = searchParams.get("revisado");
  const pesadas = await prisma.ticketPesada.findMany({
    where: {
      ...(viajeId && { viajeId }),
      ...(revisado === "true" || revisado === "false" ? { revisado: revisado === "true" } : {}),
    },
    include: {
      viaje: { select: { id: true, origen: true, destino: true, cliente: true } },
      vehiculo: { select: { id: true, patente: true } },
    },
    orderBy: { fecha: "desc" },
    take: 500,
  });
  return NextResponse.json(pesadas);
}
