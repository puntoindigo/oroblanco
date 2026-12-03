import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { emitirFactura, prepararFactura } from "@/lib/arca/servicio";

export const maxDuration = 120;

/**
 * POST /api/arca/facturar { viajeId, confirmar?, forzar? }
 * - sin `confirmar`: vista previa (tipo, receptor, importes, número estimado). No llama a ARCA.
 * - `confirmar: true`: pide el CAE y guarda la factura. `forzar` permite una segunda factura del mismo viaje.
 */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { viajeId?: unknown; confirmar?: unknown; forzar?: unknown };
  const viajeId = typeof body.viajeId === "string" ? body.viajeId : "";
  if (!viajeId) return NextResponse.json({ error: "Falta viajeId" }, { status: 400 });
  try {
    if (body.confirmar !== true) return NextResponse.json({ vistaPrevia: await prepararFactura(viajeId) });
    const r = await emitirFactura(viajeId, { forzar: body.forzar === true });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Error";
    console.error("[arca/facturar]", msg);
    return NextResponse.json({ error: msg }, { status: 422 });
  }
}
