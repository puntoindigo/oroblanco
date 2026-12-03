import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { probarConexion } from "@/lib/arca/servicio";

export const maxDuration = 120;

/** POST /api/arca/probar — WSAA + FEDummy + último comprobante autorizado (no emite nada). */
export async function POST() {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json(await probarConexion());
}
