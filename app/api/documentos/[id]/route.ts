import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { esNoEncontrado, logBorrado } from "@/lib/auditoria";
import { parseFechaDoc } from "@/lib/vencimientos";
import { borrarArchivoBlob } from "@/lib/eir";

type Params = { params: Promise<{ id: string }> };

/** PATCH /api/documentos/[id] — por ahora solo vencimiento, nombre y notas. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  const data: { vencimiento?: Date | null; nombre?: string; notas?: string | null } = {};
  if ("vencimiento" in body) {
    const v = parseFechaDoc(body.vencimiento);
    if (v === "invalida") return NextResponse.json({ error: "Vencimiento inválido" }, { status: 400 });
    data.vencimiento = v;
  }
  if (typeof body.nombre === "string" && body.nombre.trim()) data.nombre = body.nombre.trim().slice(0, 200);
  if ("notas" in body) data.notas = body.notas ? String(body.notas).slice(0, 2000) : null;

  const doc = await prisma.documento.update({ where: { id }, data }).catch(() => null);
  if (!doc) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const { archivoUrl, ...publico } = doc;
  return NextResponse.json({ ...publico, tieneArchivo: !!archivoUrl });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  let doc;
  try {
    doc = await prisma.documento.delete({ where: { id } });
  } catch (e) {
    if (esNoEncontrado(e)) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    throw e;
  }
  logBorrado("documento", id, session.email);
  // Solo se borra el archivo si ningún otro documento lo usa.
  if (doc.archivoUrl && !(await prisma.documento.count({ where: { archivoUrl: doc.archivoUrl } }))) {
    await borrarArchivoBlob(doc.archivoUrl, "documentos");
  }
  return NextResponse.json({ ok: true });
}
