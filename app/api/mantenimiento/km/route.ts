import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { KM_MAX } from "@/lib/mantenimiento-calculo";

/** Actualiza el odómetro (kmActual) de un camión. Body: { vehiculoId, km }. */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { vehiculoId?: unknown; km?: unknown } | null;
  const vehiculoId = body?.vehiculoId;
  const km = typeof body?.km === "string" ? Number(body.km) : body?.km;
  if (typeof vehiculoId !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(vehiculoId)) {
    return NextResponse.json({ error: "Camión inválido" }, { status: 400 });
  }
  if (typeof km !== "number" || !Number.isInteger(km) || km < 0 || km > KM_MAX) {
    return NextResponse.json({ error: "Km inválido (entero positivo)" }, { status: 400 });
  }
  const existe = await prisma.vehiculo.findUnique({ where: { id: vehiculoId }, select: { id: true } });
  if (!existe) return NextResponse.json({ error: "Camión no encontrado" }, { status: 404 });

  const v = await prisma.vehiculo.update({ where: { id: vehiculoId }, data: { kmActual: km }, select: { id: true, kmActual: true } });
  return NextResponse.json(v);
}
