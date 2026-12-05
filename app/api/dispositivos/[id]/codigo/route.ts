import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { nuevoCodigoAlta } from "@/lib/dispositivos";
import { respuestaAlta } from "@/lib/dispositivos-admin";

/**
 * POST /api/dispositivos/[id]/codigo — (admin) código de alta nuevo (el anterior deja de servir).
 * Sirve si el código venció o para pasar el alta a otro celular: al canjearlo, el token viejo se revoca.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const d = await prisma.dispositivo.findUnique({ where: { id }, select: { activo: true } });
  if (!d?.activo) return NextResponse.json({ error: "Celular no encontrado" }, { status: 404 });
  const { codigo, vence } = await nuevoCodigoAlta(id);
  return NextResponse.json(await respuestaAlta(req, id, codigo, vence));
}
