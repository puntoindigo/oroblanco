import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { fechaAR } from "@/lib/imagen-cliente";

/** Descarta el presupuesto: pasa a CANCELADO y deja el motivo en notas. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  let motivo = "";
  try {
    const body = (await req.json()) as Record<string, unknown> | null;
    motivo = typeof body?.motivo === "string" ? body.motivo.trim() : "";
  } catch {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  if (!motivo) return NextResponse.json({ error: "Indicá el motivo" }, { status: 400 });
  if (motivo.length > 500) return NextResponse.json({ error: "El motivo supera 500 caracteres" }, { status: 400 });

  const v = await prisma.viaje.findUnique({ where: { id }, select: { estado: true, notas: true, respondidoAt: true } });
  if (!v) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (v.estado !== "PRESUPUESTO") {
    return NextResponse.json({ error: "Este presupuesto ya fue confirmado o descartado" }, { status: 409 });
  }
  const linea = `[Presupuesto descartado ${fechaAR(new Date(), false)}] ${motivo}`;
  const r = await prisma.viaje.updateMany({
    where: { id, estado: "PRESUPUESTO" },
    data: {
      estado: "CANCELADO",
      notas: v.notas ? `${v.notas}\n${linea}` : linea,
      ...(!v.respondidoAt && { respondidoAt: new Date() }),
    },
  });
  if (!r.count) return NextResponse.json({ error: "Este presupuesto ya fue confirmado o descartado" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
