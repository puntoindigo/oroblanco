// Helpers HTTP de los reportes (validación de ?mes= y respuesta CSV). Solo servidor.
import { NextResponse } from "next/server";
import { nombreArchivo, parseMes, type Mes } from "./reportes-calculo";

/** Lee y valida ?mes=YYYY-MM. Devuelve el mes o una respuesta 400. */
export function mesDeRequest(req: Request): Mes | NextResponse {
  const mes = parseMes(new URL(req.url).searchParams.get("mes"));
  if (!mes) return NextResponse.json({ error: "Parámetro mes inválido (formato YYYY-MM)" }, { status: 400 });
  return mes;
}

export function respuestaCsv(csv: string, nombre: string): NextResponse {
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nombreArchivo(nombre)}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const noAutorizado = () => NextResponse.json({ error: "No autorizado" }, { status: 401 });
