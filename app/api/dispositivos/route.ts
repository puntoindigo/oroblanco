import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { nuevoCodigoAlta } from "@/lib/dispositivos";
import { asignacionDeBody, respuestaAlta } from "@/lib/dispositivos-admin";

/**
 * POST /api/dispositivos — (admin) da de alta un celular asignado a un camión y/o chofer.
 * Body { vehiculoId?, empleadoId?, nombre? }. Responde el código de alta (un solo uso, 24 h), el link
 * corto y el QR para escanear con el celular nuevo. El código no se puede volver a ver: se guarda hasheado.
 */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  const a = await asignacionDeBody(b);
  if (!a.ok) return NextResponse.json({ error: a.error }, { status: 400 });

  const nombre =
    (typeof b.nombre === "string" && b.nombre.trim().slice(0, 60)) ||
    `Celular ${[a.patente, a.chofer].filter(Boolean).join(" · ")}`.slice(0, 80);
  const d = await prisma.dispositivo.create({
    data: { nombre, vehiculoId: a.vehiculoId, empleadoId: a.empleadoId },
    select: { id: true },
  });
  const { codigo, vence } = await nuevoCodigoAlta(d.id);
  return NextResponse.json(await respuestaAlta(req, d.id, codigo, vence));
}
