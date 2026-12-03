import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { configurar, produccionHabilitada } from "@/lib/arca/servicio";

/** POST /api/arca/config { ambiente, puntoVenta } */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { ambiente?: unknown; puntoVenta?: unknown };
  const ambiente = body.ambiente === "produccion" ? "produccion" : body.ambiente === "homologacion" ? "homologacion" : null;
  const puntoVenta = Number(body.puntoVenta);
  if (!ambiente) return NextResponse.json({ error: "Ambiente inválido" }, { status: 400 });
  if (ambiente === "produccion" && !produccionHabilitada()) {
    return NextResponse.json(
      { error: "Producción no está habilitada: el dueño tiene que cargar ARCA_PRODUCCION_HABILITADA=1 en Vercel." },
      { status: 403 }
    );
  }
  if (!Number.isInteger(puntoVenta) || puntoVenta < 1 || puntoVenta > 99999) {
    return NextResponse.json({ error: "Punto de venta inválido" }, { status: 400 });
  }
  await configurar(ambiente, puntoVenta);
  return NextResponse.json({ ok: true });
}
