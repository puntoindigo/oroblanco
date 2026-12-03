import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { dataEIRDesdeBody, esUrlBlob } from "@/lib/eir";
import { marcarEirRecibido } from "@/lib/tracking";
import { vincularEmpleado, vincularVehiculo } from "@/lib/vinculos";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  const data = dataEIRDesdeBody(body);
  if (!data.fecha) return NextResponse.json({ error: "Falta la fecha" }, { status: 400 });
  if (!data.contenedorNum) return NextResponse.json({ error: "Falta el número de contenedor" }, { status: 400 });

  // archivoUrl solo puede venir de nuestro Blob (lo devuelve /api/eir/ocr).
  const archivoUrl = esUrlBlob(body.archivoUrl) ? body.archivoUrl : null;

  // Camión y chofer: los explícitos mandan; si no, se buscan por patente / nombre leídos.
  if (!data.vehiculoId) data.vehiculoId = await vincularVehiculo(data.camionPatente as string | null);
  if (!data.empleadoId) data.empleadoId = await vincularEmpleado(data.choferNombre as string | null);

  try {
    const eir = await prisma.eIR.create({
      data: {
        ...(data as Prisma.EIRUncheckedCreateInput),
        fecha: data.fecha as Date,
        movimiento: (data.movimiento as string) ?? "OTRO",
        archivoUrl,
        ocrRaw: body.ocrRaw && typeof body.ocrRaw === "object" ? (body.ocrRaw as Prisma.InputJsonValue) : undefined,
        origen: "admin",
        revisado: true,
      },
    });
    if (eir.viajeId) await marcarEirRecibido(eir.viajeId);
    return NextResponse.json(eir);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") return NextResponse.json({ error: "Ya existe un EIR con ese número" }, { status: 409 });
      if (e.code === "P2003") return NextResponse.json({ error: "El viaje, vehículo o chofer no existe" }, { status: 400 });
    }
    throw e;
  }
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const viajeId = searchParams.get("viajeId");
  const contenedor = searchParams.get("contenedor")?.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const revisado = searchParams.get("revisado");

  const eirs = await prisma.eIR.findMany({
    where: {
      ...(viajeId && { viajeId }),
      ...(contenedor && { contenedorNum: { contains: contenedor } }),
      ...(revisado === "true" || revisado === "false" ? { revisado: revisado === "true" } : {}),
    },
    include: { viaje: { select: { id: true, origen: true, destino: true, cliente: true, estado: true } } },
    orderBy: { fecha: "desc" },
    take: 500,
  });
  return NextResponse.json(eirs);
}
