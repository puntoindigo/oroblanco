import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { guardarCertificado } from "@/lib/arca/servicio";

/** POST /api/arca/certificado { pem } — guarda el certificado que devolvió ARCA (validado contra la clave). */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { pem?: unknown };
  const pem = typeof body.pem === "string" ? body.pem : "";
  if (!pem || pem.length > 20_000) return NextResponse.json({ error: "Pegá el certificado (.crt)" }, { status: 400 });
  try {
    const info = await guardarCertificado(pem);
    if (!info.ok) return NextResponse.json({ error: info.error, info }, { status: 400 });
    return NextResponse.json({ ok: true, info });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error" }, { status: 400 });
  }
}
