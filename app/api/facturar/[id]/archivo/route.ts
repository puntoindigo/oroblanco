import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { esUrlBlob, leerArchivoBlob } from "@/lib/eir";

type Params = { params: Promise<{ id: string }> };

const TIPOS_OK = new Set(["application/pdf", "image/jpeg", "image/png"]);
const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

/** GET /api/facturar/[id]/archivo — PDF/foto adjunto de una factura (solo admins). ?descargar=1 lo baja. */
export async function GET(req: NextRequest, { params }: Params) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const f = await prisma.factura.findUnique({
    where: { id },
    select: { archivoUrl: true, archivoTipo: true, tipo: true, puntoVenta: true, numero: true },
  });
  if (!f?.archivoUrl || !esUrlBlob(f.archivoUrl, "documentos")) return NextResponse.json({ error: "Sin archivo" }, { status: 404 });

  const r = await leerArchivoBlob(f.archivoUrl).catch(() => null);
  if (!r || r.statusCode !== 200) return NextResponse.json({ error: "Archivo no disponible" }, { status: 404 });
  const tipo = f.archivoTipo && TIPOS_OK.has(f.archivoTipo) ? f.archivoTipo : "application/octet-stream";
  const nombre = `${f.tipo.replace(/\s+/g, "_")}_${f.puntoVenta}-${f.numero}.${EXT[tipo] ?? "bin"}`.replace(/[^\w.-]/g, "_");
  return new NextResponse(r.stream, {
    headers: {
      "Content-Type": tipo,
      "Content-Disposition": `${tipo === "application/octet-stream" || req.nextUrl.searchParams.get("descargar") === "1" ? "attachment" : "inline"}; filename="${nombre}"`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    },
  });
}
