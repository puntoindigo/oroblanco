import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { esUrlBlob, leerArchivoBlob } from "@/lib/eir";

type Params = { params: Promise<{ id: string }> };

const TIPOS_OK = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** GET /api/gastos/[id]/comprobante — foto/PDF del ticket de un gasto (solo admins). ?descargar=1 lo baja. */
export async function GET(req: NextRequest, { params }: Params) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  if (!/^[a-z0-9_-]{10,64}$/i.test(id)) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const g = await prisma.gasto.findUnique({ where: { id }, select: { comprobanteUrl: true } });
  if (!g?.comprobanteUrl || !esUrlBlob(g.comprobanteUrl, "gastos")) return NextResponse.json({ error: "Sin comprobante" }, { status: 404 });

  const r = await leerArchivoBlob(g.comprobanteUrl).catch(() => null);
  if (!r || r.statusCode !== 200) return NextResponse.json({ error: "Archivo no disponible" }, { status: 404 });
  const ct = r.blob.contentType;
  const tipo = ct && TIPOS_OK.has(ct) ? ct : "application/octet-stream";
  const nombre = `gasto-${id}.${EXT[tipo] ?? "bin"}`;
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
