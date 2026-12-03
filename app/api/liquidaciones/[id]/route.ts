import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { textoOpcional, validarParams } from "@/lib/liquidacion-calculo";
import { borrarLiquidacion, ErrorLiquidacion, recalcularLiquidacion } from "@/lib/liquidaciones";

type Params = { params: Promise<{ id: string }> };
const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function errorResp(err: unknown, accion: string) {
  if (err instanceof ErrorLiquidacion) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error(`[liquidaciones] error al ${accion}`, err instanceof Error ? err.message : err);
  return NextResponse.json({ error: `No se pudo ${accion} la liquidación` }, { status: 500 });
}

export async function GET(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });

  const liq = await prisma.liquidacion.findUnique({
    where: { id },
    include: { empleado: { select: { id: true, nombre: true, apellido: true, cuit: true, legajo: true } } },
  });
  if (!liq) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  return NextResponse.json(liq);
}

/** Cambia los parámetros de cálculo / notas de un borrador. El total lo recalcula el servidor. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Body inválido" }, { status: 400 });
  const p = validarParams(body as Record<string, unknown>);
  if ("error" in p) return NextResponse.json({ error: p.error }, { status: 400 });
  const notas = textoOpcional((body as Record<string, unknown>).notas, 2000);
  if (notas === undefined) return NextResponse.json({ error: "Notas inválidas" }, { status: 400 });

  try {
    return NextResponse.json(await recalcularLiquidacion(id, p.params, notas));
  } catch (err) {
    return errorResp(err, "actualizar");
  }
}

/** Borra un borrador y libera sus viajes. Las pagadas no se borran. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });

  try {
    await borrarLiquidacion(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResp(err, "borrar");
  }
}
