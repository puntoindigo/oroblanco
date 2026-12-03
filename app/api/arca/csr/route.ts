import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { credenciales } from "@/lib/arca/config";
import { generarCredenciales } from "@/lib/arca/servicio";

/** GET /api/arca/csr — descarga el CSR para subir a ARCA. */
export async function GET() {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { csrPem } = await credenciales();
  if (!csrPem) return NextResponse.json({ error: "Todavía no se generó el CSR" }, { status: 404 });
  return new NextResponse(csrPem, {
    headers: {
      "Content-Type": "application/pkcs10",
      "Content-Disposition": 'attachment; filename="oroblanco-arca.csr"',
      "Cache-Control": "no-store",
    },
  });
}

/** POST /api/arca/csr { forzar? } — genera la clave privada (queda cifrada en la DB) y el CSR. */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { forzar?: boolean };
  try {
    await generarCredenciales(body.forzar === true);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error" }, { status: 409 });
  }
}
