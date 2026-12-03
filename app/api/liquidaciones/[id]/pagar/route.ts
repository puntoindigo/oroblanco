import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { parseFechaDia } from "@/lib/liquidacion-calculo";
import { ErrorLiquidacion, pagarLiquidacion } from "@/lib/liquidaciones";

type Params = { params: Promise<{ id: string }> };

/**
 * Marca pagada la liquidación (body opcional { fecha: "YYYY-MM-DD" }) y crea el Gasto SUELDO por el total,
 * recalculado con los precios actuales. Si el total difiere del borrador, la respuesta trae `aviso`.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });

  const body = (await req.json().catch(() => ({}))) as { fecha?: unknown } | null;
  let fecha: Date;
  if (body?.fecha) {
    const f = parseFechaDia(body.fecha);
    if (!f) return NextResponse.json({ error: "Fecha de pago inválida" }, { status: 400 });
    fecha = f;
  } else {
    const ar = new Date(Date.now() - 3 * 3600_000); // hoy en Argentina
    fecha = new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth(), ar.getUTCDate()));
  }

  try {
    const { liquidacion, aviso } = await pagarLiquidacion(id, fecha);
    return NextResponse.json({ ...liquidacion, aviso });
  } catch (err) {
    if (err instanceof ErrorLiquidacion) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[liquidaciones] error al pagar", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "No se pudo marcar como pagada" }, { status: 500 });
  }
}
