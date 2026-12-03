import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { resumenMensual } from "@/lib/reportes";
import { mesDeRequest, noAutorizado } from "@/lib/reportes-http";

export const dynamic = "force-dynamic";

/** GET /api/reportes/resumen?mes=YYYY-MM → resumen mensual de gestión (JSON). */
export async function GET(req: Request) {
  if (!(await getSession())) return noAutorizado();
  const mes = mesDeRequest(req);
  if (mes instanceof NextResponse) return mes;
  return NextResponse.json({ mes: mes.clave, ...(await resumenMensual(mes)) }, { headers: { "Cache-Control": "private, no-store" } });
}
