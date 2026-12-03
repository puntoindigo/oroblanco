import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { tarifaSugerida } from "@/lib/tarifas";

/** GET ?origen=&destino=&tipoContenedor=&tipoCarga=&fecha=AAAA-MM-DD → { tarifa | null } */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const corto = (k: string, max = 200) => (sp.get(k) ?? "").slice(0, max);
  const origen = corto("origen");
  const destino = corto("destino");
  if (!origen || !destino) return NextResponse.json({ error: "Faltan origen y destino" }, { status: 400 });
  const f = sp.get("fecha");
  const fecha = f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? new Date(`${f}T12:00:00-03:00`) : new Date();
  const tarifa = await tarifaSugerida(origen, destino, corto("tipoContenedor", 20) || null, corto("tipoCarga") || null, fecha);
  return NextResponse.json({ tarifa });
}
