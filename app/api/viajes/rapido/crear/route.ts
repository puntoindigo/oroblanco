import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { LINK_CHOFER_BASE } from "@/lib/viaje-rapido";
import { crearDesdeBorradores, ErrorValidacion } from "@/lib/viaje-rapido-server";

/** POST { borradores: Borrador[], texto? } → { viajes: [{ id, numero, cliente, destino, fecha, linkChofer }] } */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = await req.json().catch(() => null);
  try {
    const creados = await crearDesdeBorradores(body);
    return NextResponse.json({
      viajes: creados.map((v) => ({
        id: v.id,
        numero: v.numero,
        cliente: v.cliente,
        destino: v.destino,
        fecha: v.fecha,
        linkChofer: v.trackingToken ? `${LINK_CHOFER_BASE}${v.trackingToken}` : null,
      })),
    });
  } catch (e) {
    if (e instanceof ErrorValidacion) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
