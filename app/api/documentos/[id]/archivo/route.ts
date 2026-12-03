import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { esUrlBlob, leerArchivoBlob } from "@/lib/eir";

type Params = { params: Promise<{ id: string }> };

const TIPOS_OK = new Set(["application/pdf", "image/jpeg", "image/png"]);
const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

/** GET /api/documentos/[id]/archivo — sirve el archivo privado del documento solo a admins. */
export async function GET(req: NextRequest, { params }: Params) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const doc = await prisma.documento.findUnique({ where: { id }, select: { archivoUrl: true, archivoTipo: true, nombre: true } });
  if (!doc?.archivoUrl || !esUrlBlob(doc.archivoUrl, "documentos")) return NextResponse.json({ error: "Sin archivo" }, { status: 404 });

  const r = await leerArchivoBlob(doc.archivoUrl).catch(() => null);
  if (!r || r.statusCode !== 200) return NextResponse.json({ error: "Archivo no disponible" }, { status: 404 });
  const tipo = doc.archivoTipo && TIPOS_OK.has(doc.archivoTipo) ? doc.archivoTipo : "application/octet-stream";
  const base = doc.nombre.normalize("NFD").replace(/[^\w.-]+/g, "_").slice(0, 80) || "documento";
  const nombre = `${base}.${EXT[tipo] ?? "bin"}`;
  return new NextResponse(r.stream, {
    headers: {
      "Content-Type": tipo,
      // ?descargar=1 fuerza la descarga (para reenviarlo desde el celular).
      "Content-Disposition": `${tipo === "application/octet-stream" || req.nextUrl.searchParams.get("descargar") === "1" ? "attachment" : "inline"}; filename="${nombre}"`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      // Un PDF con JavaScript no puede actuar sobre el dominio del admin.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    },
  });
}
