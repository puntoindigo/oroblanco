import { prisma } from "@/lib/prisma";
import { fechaAR } from "@/lib/imagen-cliente";
import type { ViajeOpt } from "@/components/admin/eir-upload";

/** Viajes recientes no cancelados, para el selector de "viaje asociado" de un EIR. */
export async function viajesParaEir(incluirId?: string | null): Promise<ViajeOpt[]> {
  const viajes = await prisma.viaje.findMany({
    where: {
      OR: [{ estado: { not: "CANCELADO" } }, ...(incluirId ? [{ id: incluirId }] : [])],
    },
    select: { id: true, fecha: true, createdAt: true, origen: true, destino: true, cliente: true, empresa: true, contenedorNum: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return viajes.map((v) => ({
    id: v.id,
    label: [
      fechaAR(v.fecha ?? v.createdAt, false),
      `${v.origen}→${v.destino}`,
      v.empresa?.trim() || v.cliente,
      v.contenedorNum,
    ]
      .filter(Boolean)
      .join(" · "),
  }));
}
