import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { esNoEncontrado, logBorrado } from "@/lib/auditoria";
import { completarVgmViaje, dataPesadaDesdeBody } from "@/lib/pesada";
import { vincularVehiculo } from "@/lib/vinculos";
import { borrarArchivoBlob } from "@/lib/eir";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const ticket = await prisma.ticketPesada.findUnique({
    where: { id },
    include: {
      viaje: { select: { id: true, origen: true, destino: true, cliente: true } },
      vehiculo: { select: { id: true, patente: true } },
    },
  });
  if (!ticket) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  return NextResponse.json(ticket);
}

export async function PUT(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  const data = dataPesadaDesdeBody({ revisado: true, ...body });
  if ("camionPatente" in body && !data.vehiculoId) data.vehiculoId = await vincularVehiculo(data.camionPatente as string | null);
  try {
    const ticket = await prisma.ticketPesada.update({ where: { id }, data });
    await completarVgmViaje(ticket.viajeId, ticket.pesoBruto);
    return NextResponse.json(ticket);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2025") return NextResponse.json({ error: "No encontrado" }, { status: 404 });
      if (e.code === "P2002") return NextResponse.json({ error: "Ya existe un ticket con ese número" }, { status: 409 });
      if (e.code === "P2003") return NextResponse.json({ error: "El viaje o vehículo no existe" }, { status: 400 });
    }
    throw e;
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  let archivoUrl: string | null = null;
  try {
    ({ archivoUrl } = await prisma.ticketPesada.delete({ where: { id }, select: { archivoUrl: true } }));
  } catch (e) {
    if (esNoEncontrado(e)) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    throw e;
  }
  // Borra también el archivo del Blob privado, salvo que otro registro use la misma URL.
  // borrarArchivoBlob no lanza: si el blob ya no existe, el borrado del registro igual queda OK.
  if (archivoUrl) {
    const [mismo, otro] = await Promise.all([
      prisma.ticketPesada.count({ where: { archivoUrl } }),
      prisma.eIR.count({ where: { archivoUrl } }),
    ]).catch(() => [1, 0]);
    if (mismo + otro === 0) await borrarArchivoBlob(archivoUrl, "pesadas");
  }
  logBorrado("pesada", id, session.email);
  return NextResponse.json({ ok: true });
}
