import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { parseFechaDoc, TIPOS_DOCUMENTO } from "@/lib/vencimientos";
import { sincronizarCiaSeguro } from "@/lib/documento-vehiculo";
import { blobConfigurado, subirArchivoBlob, tipoPorMagicBytes } from "@/lib/eir";
import { invalidarSeguros } from "@/lib/seguros-cache";

const MAX_ARCHIVO_DOC = 4 * 1024 * 1024; // límite de body de Vercel Functions es 4.5 MB
const ID_RE = /^[a-z0-9]{10,40}$/i;
const idOpcional = (v: unknown) => (typeof v === "string" && ID_RE.test(v) ? v : null);

function urlValida(u: unknown): string | null | "invalida" {
  if (!u) return null;
  const s = String(u).trim();
  if (!s) return null;
  try {
    const p = new URL(s);
    return p.protocol === "https:" || p.protocol === "http:" ? s.slice(0, 2000) : "invalida";
  } catch {
    return "invalida";
  }
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const empleadoId = searchParams.get("empleadoId");
  const vehiculoId = searchParams.get("vehiculoId");
  const viajeId = searchParams.get("viajeId");
  const tipo = searchParams.get("tipo");

  const docs = await prisma.documento.findMany({
    where: {
      ...(empleadoId ? { empleadoId } : {}),
      ...(vehiculoId ? { vehiculoId } : {}),
      ...(viajeId ? { viajeId } : {}),
      ...(tipo ? { tipo } : {}),
    },
    include: {
      empleado: { select: { id: true, nombre: true, apellido: true } },
      vehiculo: { select: { id: true, patente: true, modelo: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  // La URL del blob privado no sale al cliente: el archivo se baja por /api/documentos/[id]/archivo.
  return NextResponse.json(
    docs.map(({ archivoUrl, ...d }) => ({ ...d, tieneArchivo: !!archivoUrl, archivoHref: archivoUrl ? `/api/documentos/${d.id}/archivo` : null }))
  );
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  // Acepta JSON (solo link) o multipart con campo "archivo" (PDF/JPG/PNG ≤ 4 MB → Blob privado).
  let body: Record<string, unknown> | null;
  let archivo: File | null = null;
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_ARCHIVO_DOC + 256 * 1024) {
      return NextResponse.json({ error: "El archivo supera 4 MB" }, { status: 413 });
    }
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "Formulario inválido" }, { status: 400 });
    body = {};
    for (const [k, v] of form.entries()) {
      if (typeof v === "string") body[k] = v;
      else if (k === "archivo" && v.size > 0) archivo = v;
    }
  } else {
    body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  }
  if (!body) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  const tipo = String(body.tipo ?? "").trim();
  const nombre = String(body.nombre ?? "").trim().slice(0, 200);
  if (!tipo || !nombre) return NextResponse.json({ error: "tipo y nombre son requeridos" }, { status: 400 });
  if (!TIPOS_DOCUMENTO[tipo]) return NextResponse.json({ error: "Tipo de documento desconocido" }, { status: 400 });

  const fecha = parseFechaDoc(body.fecha);
  const vencimiento = parseFechaDoc(body.vencimiento);
  if (fecha === "invalida") return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  if (vencimiento === "invalida") return NextResponse.json({ error: "Vencimiento inválido (DD/MM/AAAA)" }, { status: 400 });
  const url = urlValida(body.url);
  if (url === "invalida") return NextResponse.json({ error: "URL de archivo inválida" }, { status: 400 });
  const monto = body.monto != null && body.monto !== "" ? parseFloat(String(body.monto)) : null;

  let archivoUrl: string | null = null;
  let archivoTipo: string | null = null;
  if (archivo) {
    if (archivo.size > MAX_ARCHIVO_DOC) return NextResponse.json({ error: "El archivo supera 4 MB" }, { status: 413 });
    const buf = Buffer.from(await archivo.arrayBuffer());
    archivoTipo = tipoPorMagicBytes(buf);
    if (!archivoTipo) return NextResponse.json({ error: "Solo se aceptan PDF, JPG o PNG" }, { status: 400 });
    if (!blobConfigurado()) return NextResponse.json({ error: "El almacenamiento de archivos no está configurado" }, { status: 503 });
    try {
      archivoUrl = await subirArchivoBlob(buf, archivoTipo, "documentos");
    } catch (e) {
      console.error("[documentos] blob", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "No se pudo guardar el archivo" }, { status: 502 });
    }
  }

  const doc = await prisma.documento.create({
    data: {
      tipo,
      nombre,
      url,
      archivoUrl,
      archivoTipo: archivoUrl ? archivoTipo : null,
      fecha,
      vencimiento,
      monto: monto != null && Number.isFinite(monto) ? monto : null,
      empleadoId: idOpcional(body.empleadoId),
      vehiculoId: idOpcional(body.vehiculoId),
      viajeId: idOpcional(body.viajeId),
      notas: body.notas ? String(body.notas).slice(0, 2000) : null,
    },
  });
  if (doc.tipo === "seguro_vehiculo") await sincronizarCiaSeguro(doc.vehiculoId);
  const { archivoUrl: _blob, ...publico } = doc;
  void _blob;
  invalidarSeguros();
  return NextResponse.json({ ...publico, tieneArchivo: !!archivoUrl }, { status: 201 });
}
