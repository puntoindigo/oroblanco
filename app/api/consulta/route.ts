import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { responderConsulta } from "@/lib/consulta-server";
import { puedeVerPlata } from "@/lib/permisos";

export const maxDuration = 30;

/** POST { pregunta } → { respuesta, fuente, eleccion, aviso }. Solo lectura: no modifica nada. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { pregunta?: unknown } | null;
  const pregunta = typeof body?.pregunta === "string" ? body.pregunta.trim() : "";
  if (!pregunta) return NextResponse.json({ error: "Escribí o decí la pregunta" }, { status: 400 });
  if (pregunta.length > 500) return NextResponse.json({ error: "La pregunta es demasiado larga (máx. 500)" }, { status: 400 });
  return NextResponse.json(await responderConsulta(pregunta, new Date(), { verPlata: puedeVerPlata(session) }));
}
