import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { viajesExport } from "@/lib/reportes";
import { csvViajes } from "@/lib/reportes-calculo";
import { ESTADO_VIAJE_LABELS } from "@/lib/constants";
import { mesDeRequest, noAutorizado, respuestaCsv } from "@/lib/reportes-http";

export const dynamic = "force-dynamic";

/** GET /api/reportes/viajes?mes=YYYY-MM → CSV de los viajes del mes (por fecha del viaje, o de alta si no tiene). */
export async function GET(req: Request) {
  if (!(await getSession())) return noAutorizado();
  const mes = mesDeRequest(req);
  if (mes instanceof NextResponse) return mes;
  const viajes = await viajesExport(mes);
  return respuestaCsv(csvViajes(viajes, ESTADO_VIAJE_LABELS), `viajes-${mes.clave}`);
}
