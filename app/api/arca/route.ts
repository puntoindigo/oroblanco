import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { estadoArca } from "@/lib/arca/servicio";

/** GET /api/arca — estado de credenciales y configuración (nunca devuelve la clave privada). */
export async function GET() {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json(await estadoArca());
}
