import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { parseFechaDia, precioNeto } from "@/lib/liquidacion-calculo";
import { viajesDisponibles } from "@/lib/liquidaciones";

export const dynamic = "force-dynamic";

/** GET ?empleadoId=&desde=YYYY-MM-DD&hasta=YYYY-MM-DD → viajes liquidables y sin liquidar del chofer. */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const empleadoId = sp.get("empleadoId") ?? "";
  const desde = parseFechaDia(sp.get("desde"));
  const hasta = parseFechaDia(sp.get("hasta"));
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(empleadoId)) return NextResponse.json({ error: "Elegí un chofer" }, { status: 400 });
  if (!desde || !hasta || hasta < desde) return NextResponse.json({ error: "Período inválido" }, { status: 400 });

  const viajes = await viajesDisponibles(empleadoId, desde, hasta);
  return NextResponse.json(
    viajes.map((v) => ({
      id: v.id,
      fecha: (v.fecha ?? v.createdAt).toISOString(),
      estado: v.estado,
      origen: v.origen,
      destino: v.destino,
      cliente: v.empresa || v.cliente,
      contenedorNum: v.contenedorNum,
      precio: v.precio,
      precioConIva: v.precioConIva,
      precioNeto: precioNeto(v.precio, v.precioConIva),
    }))
  );
}
