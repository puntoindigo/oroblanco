import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { asignacionDeBody } from "@/lib/dispositivos-admin";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/dispositivos/[id] — (admin) reasigna el celular: { vehiculoId?, empleadoId?, nombre? }. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  const a = await asignacionDeBody(b);
  if (!a.ok) return NextResponse.json({ error: a.error }, { status: 400 });
  const nombre = typeof b.nombre === "string" && b.nombre.trim() ? b.nombre.trim().slice(0, 60) : undefined;
  const { count } = await prisma.dispositivo.updateMany({
    where: { id, activo: true },
    data: { vehiculoId: a.vehiculoId, empleadoId: a.empleadoId, ...(nombre ? { nombre } : {}) },
  });
  if (!count) return NextResponse.json({ error: "Celular no encontrado" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

/** DELETE /api/dispositivos/[id] — (admin) da de baja el celular: revoca el token y el código pendiente. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const { count } = await prisma.dispositivo.updateMany({
    where: { id },
    data: { activo: false, tokenHash: null, altaCodigoHash: null, altaVence: null },
  });
  if (!count) return NextResponse.json({ error: "Celular no encontrado" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
