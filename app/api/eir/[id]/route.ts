import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { esNoEncontrado, logBorrado } from "@/lib/auditoria";
import { borrarArchivoBlob, dataEIRDesdeBody } from "@/lib/eir";
import { marcarEirRecibido } from "@/lib/tracking";
import { vincularEmpleado, vincularVehiculo } from "@/lib/vinculos";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const eir = await prisma.eIR.findUnique({
    where: { id },
    include: { viaje: { select: { id: true, origen: true, destino: true, cliente: true, estado: true, contenedorNum: true } } },
  });
  if (!eir) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  return NextResponse.json(eir);
}

export async function PUT(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  // Por defecto, editar desde el admin cuenta como revisión.
  const data = dataEIRDesdeBody({ revisado: true, ...body });
  // Si cambió la patente o el chofer y no se eligió vehículo/empleado a mano, re-vincular.
  // Selector vacío o ausente = automático.
  if ("camionPatente" in body && !data.vehiculoId) data.vehiculoId = await vincularVehiculo(data.camionPatente as string | null);
  if ("choferNombre" in body && !data.empleadoId) data.empleadoId = await vincularEmpleado(data.choferNombre as string | null);
  try {
    const eir = await prisma.eIR.update({ where: { id }, data });
    if (eir.viajeId && "viajeId" in body) await marcarEirRecibido(eir.viajeId);
    return NextResponse.json(eir);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2025") return NextResponse.json({ error: "No encontrado" }, { status: 404 });
      if (e.code === "P2002") return NextResponse.json({ error: "Ya existe un EIR con ese número" }, { status: 409 });
      if (e.code === "P2003") return NextResponse.json({ error: "El viaje, vehículo o chofer no existe" }, { status: 400 });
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
    ({ archivoUrl } = await prisma.eIR.delete({ where: { id }, select: { archivoUrl: true } }));
  } catch (e) {
    if (esNoEncontrado(e)) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    throw e;
  }
  // Borra también el archivo del Blob privado, salvo que otro registro use la misma URL.
  // borrarArchivoBlob no lanza: si el blob ya no existe, el borrado del registro igual queda OK.
  if (archivoUrl) {
    const [mismo, otro] = await Promise.all([
      prisma.eIR.count({ where: { archivoUrl } }),
      prisma.ticketPesada.count({ where: { archivoUrl } }),
    ]).catch(() => [1, 0]);
    if (mismo + otro === 0) await borrarArchivoBlob(archivoUrl, "eirs");
  }
  logBorrado("eir", id, session.email);
  return NextResponse.json({ ok: true });
}
