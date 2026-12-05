import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { validarCuitDv } from "@/lib/cuit";
import { clientePorCuit } from "@/lib/clientes";
import { consultarPadron } from "@/lib/arca/padron";

export const maxDuration = 60;

/** GET ?cuit= → cliente existente con ese CUIT, o la razón social del padrón de ARCA si se puede. */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const v = validarCuitDv(req.nextUrl.searchParams.get("cuit"));
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const existente = await clientePorCuit(v.cuit);
  if (existente) return NextResponse.json({ cuit: v.cuit, existente, padron: null, motivo: null });
  const { persona, motivo } = await consultarPadron(v.cuit);
  return NextResponse.json({ cuit: v.cuit, existente: null, padron: persona, motivo });
}
