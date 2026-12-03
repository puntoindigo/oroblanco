import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { leerFotoEIR } from "@/lib/eir";

type Params = { params: Promise<{ id: string }> };

/** GET /api/pesadas/[id]/foto — sirve la foto privada del ticket de pesada solo a admins. */
export async function GET(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const ticket = await prisma.ticketPesada.findUnique({ where: { id }, select: { archivoUrl: true } });
  if (!ticket?.archivoUrl) return NextResponse.json({ error: "Sin foto" }, { status: 404 });

  const r = await leerFotoEIR(ticket.archivoUrl).catch(() => null);
  if (!r || r.statusCode !== 200) return NextResponse.json({ error: "Foto no disponible" }, { status: 404 });
  return new NextResponse(r.stream, {
    headers: {
      "Content-Type": r.blob.contentType ?? "image/jpeg",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
