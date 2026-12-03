import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

/** GET /api/tpr/buques?estado=Programado&desde=2026-12-01 — escalas guardadas (sync con /sync). */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const estado = searchParams.get("estado");
  const desde = searchParams.get("desde");
  const desdeDate = desde ? new Date(desde) : null;

  const buques = await prisma.buqueTPR.findMany({
    where: {
      ...(estado && { estado }),
      ...(desdeDate && !isNaN(desdeDate.getTime()) && { eta: { gte: desdeDate } }),
    },
    orderBy: { eta: "asc" },
    take: 200,
  });
  const ultimaSync = await prisma.buqueTPR.aggregate({ _max: { updatedAt: true } });
  return NextResponse.json({ buques, ultimaSync: ultimaSync._max.updatedAt });
}
