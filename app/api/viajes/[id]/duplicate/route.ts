import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { nuevoTrackingToken } from "@/lib/tracking";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const original = await prisma.viaje.findUnique({ where: { id } });
  if (!original) return NextResponse.json({ error: "Viaje no encontrado" }, { status: 404 });

  /* eslint-disable @typescript-eslint/no-unused-vars */
  const {
    id: _id, numero: _n, createdAt: _c, updatedAt: _u, utmSource: _s, utmCampaign: _cam,
    trackingToken: _t, ubicacionLat: _la, ubicacionLng: _ln, ubicacionAt: _at,
    ...rest
  } = original;
  /* eslint-enable @typescript-eslint/no-unused-vars */

  const nuevo = await prisma.viaje.create({
    data: {
      ...rest,
      estado: "PENDIENTE",
      fechaSolicitud: new Date(),
      fecha: null,
      nroRemito: null,
      trackingToken: nuevoTrackingToken(),
      archivado: false,
      archivadoMotivo: null,
    },
  });

  return NextResponse.json(nuevo);
}
