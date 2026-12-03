import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { sincronizarEmitidas } from "@/lib/arca/sincronizar";

export const maxDuration = 300;

/**
 * POST /api/arca/sincronizar — trae de ARCA (FECompConsultar) las facturas A y B emitidas en el punto de venta
 * configurado que todavía no están en la base. Solo lectura contra ARCA; en producción solo si está habilitada.
 * Procesa hasta MAX_POR_CORRIDA comprobantes; si quedan `pendientes`, se vuelve a llamar.
 */
export async function POST() {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await sincronizarEmitidas()) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Error";
    console.error("[arca/sincronizar]", msg);
    return NextResponse.json({ error: msg }, { status: 422 });
  }
}
