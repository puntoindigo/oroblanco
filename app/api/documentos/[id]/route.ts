import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { esNoEncontrado, logBorrado } from "@/lib/auditoria";
import { parseFechaDoc, TIPOS_DOCUMENTO } from "@/lib/vencimientos";
import { sincronizarCiaSeguro } from "@/lib/documento-vehiculo";
import { borrarArchivoBlob } from "@/lib/eir";
import { invalidarSeguros } from "@/lib/seguros-cache";

type Params = { params: Promise<{ id: string }> };

/** PATCH /api/documentos/[id] — vencimiento, nombre, notas, tipo y vínculo (vehículo / empleado). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  const data: {
    vencimiento?: Date | null; fecha?: Date | null; monto?: number | null; nombre?: string; notas?: string | null;
    tipo?: string; vehiculoId?: string | null; empleadoId?: string | null;
  } = {};
  if ("tipo" in body) {
    if (typeof body.tipo !== "string" || !TIPOS_DOCUMENTO[body.tipo]) {
      return NextResponse.json({ error: "Tipo de documento desconocido" }, { status: 400 });
    }
    data.tipo = body.tipo;
  }
  for (const k of ["vehiculoId", "empleadoId"] as const) {
    if (!(k in body)) continue;
    const v = body[k];
    if (v === null || v === "") data[k] = null;
    else if (typeof v === "string" && /^[a-z0-9]{10,40}$/i.test(v)) data[k] = v;
    else return NextResponse.json({ error: "Vínculo inválido" }, { status: 400 });
  }
  if ("vencimiento" in body) {
    const v = parseFechaDoc(body.vencimiento);
    if (v === "invalida") return NextResponse.json({ error: "Vencimiento inválido" }, { status: 400 });
    data.vencimiento = v;
  }
  if ("fecha" in body) {
    const f = parseFechaDoc(body.fecha);
    if (f === "invalida") return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
    data.fecha = f;
  }
  if ("monto" in body) {
    const m = body.monto === null || body.monto === "" ? null : Number(String(body.monto).replace(",", "."));
    if (m !== null && (!Number.isFinite(m) || m < 0 || m > 1e10)) return NextResponse.json({ error: "Monto inválido" }, { status: 400 });
    data.monto = m;
  }
  if (typeof body.nombre === "string" && body.nombre.trim()) data.nombre = body.nombre.trim().slice(0, 200);
  if ("notas" in body) data.notas = body.notas ? String(body.notas).slice(0, 2000) : null;

  const antes = await prisma.documento.findUnique({ where: { id }, select: { tipo: true, vehiculoId: true } });
  let doc;
  try {
    doc = await prisma.documento.update({ where: { id }, data });
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2003") return NextResponse.json({ error: "El vehículo o empleado no existe" }, { status: 400 });
    if (code === "P2025") return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    throw e;
  }
  if (antes?.tipo === "seguro_vehiculo" || doc.tipo === "seguro_vehiculo") {
    await sincronizarCiaSeguro(doc.vehiculoId);
    if (antes?.vehiculoId !== doc.vehiculoId) await sincronizarCiaSeguro(antes?.vehiculoId);
  }
  const { archivoUrl, ...publico } = doc;
  invalidarSeguros();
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
  if (doc.tipo === "seguro_vehiculo") await sincronizarCiaSeguro(doc.vehiculoId);
  // Solo se borra el archivo si ningún otro documento lo usa.
  if (doc.archivoUrl && !(await prisma.documento.count({ where: { archivoUrl: doc.archivoUrl } }))) {
    await borrarArchivoBlob(doc.archivoUrl, "documentos");
  }
  invalidarSeguros();
  return NextResponse.json({ ok: true });
}
