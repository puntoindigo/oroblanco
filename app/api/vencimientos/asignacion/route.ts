import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { problemasDeAsignacion } from "@/lib/vencimientos-server";

/** GET /api/vencimientos/asignacion?vehiculoId=&empleadoId= — documentos vencidos/por vencer. */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const problemas = await problemasDeAsignacion(sp.get("vehiculoId"), sp.get("empleadoId"));
  return NextResponse.json({ problemas });
}
