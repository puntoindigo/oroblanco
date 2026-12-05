import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { datosSeguros } from "@/lib/seguros";
import { planillaCSV } from "@/lib/seguros-calculo";

export const dynamic = "force-dynamic";

/** Planilla de seguros (vehículos + choferes) en CSV para Excel, para mandar a la productora. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const ahora = new Date();
  const { vehiculos, choferes } = await datosSeguros(ahora);
  const fecha = ahora.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  return new NextResponse(planillaCSV(vehiculos, choferes, ahora), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="seguros-oro-blanco-${fecha}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
