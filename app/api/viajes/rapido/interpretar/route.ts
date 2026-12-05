import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { interpretarPedido } from "@/lib/viaje-rapido-server";

export const maxDuration = 60;

/** POST { texto } → { borradores, fuente: "ia" | "heuristica", aviso } (no guarda nada). */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { texto?: unknown } | null;
  const texto = typeof body?.texto === "string" ? body.texto.trim() : "";
  if (!texto) return NextResponse.json({ error: "Escribí o dictá el pedido" }, { status: 400 });
  if (texto.length > 2000) return NextResponse.json({ error: "El texto es demasiado largo (máx. 2000)" }, { status: 400 });
  return NextResponse.json(await interpretarPedido(texto));
}
