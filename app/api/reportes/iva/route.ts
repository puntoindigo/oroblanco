import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { libroIva, librosIva } from "@/lib/reportes";
import { csvLibroIva, type LibroIva } from "@/lib/reportes-calculo";
import { mesDeRequest, noAutorizado, respuestaCsv } from "@/lib/reportes-http";

export const dynamic = "force-dynamic";

/**
 * GET /api/reportes/iva?mes=YYYY-MM                         → JSON con ventas, compras y posición del mes
 * GET /api/reportes/iva?mes=YYYY-MM&libro=ventas&formato=csv → CSV del libro (ventas | compras)
 * Excluye comprobantes de homologación; las notas de crédito restan.
 */
export async function GET(req: Request) {
  if (!(await getSession())) return noAutorizado();
  const mes = mesDeRequest(req);
  if (mes instanceof NextResponse) return mes;

  const sp = new URL(req.url).searchParams;
  const formato = sp.get("formato") ?? "json";
  if (formato !== "json" && formato !== "csv") {
    return NextResponse.json({ error: "Parámetro formato inválido (json | csv)" }, { status: 400 });
  }

  if (formato === "csv") {
    const libro = sp.get("libro");
    if (libro !== "ventas" && libro !== "compras") {
      return NextResponse.json({ error: "Parámetro libro inválido (ventas | compras)" }, { status: 400 });
    }
    const datos = await libroIva(mes, libro as LibroIva);
    return respuestaCsv(csvLibroIva(datos), `libro-iva-${libro}-${mes.clave}`);
  }

  return NextResponse.json({ mes: mes.clave, ...(await librosIva(mes)) }, { headers: { "Cache-Control": "private, no-store" } });
}
