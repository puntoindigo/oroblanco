import { prisma } from "@/lib/prisma";
import { Download, Mic, Plus } from "lucide-react";
import { NUEVO_VIAJE_HREF } from "@/lib/admin-nav";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import ViajesTable from "@/components/admin/viajes-table";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function ViajesPage() {
  await requireSession();
  const viajes = await prisma.viaje.findMany({
    select: {
      id: true, estado: true, fecha: true, origen: true, destino: true,
      tipoCarga: true, cliente: true, empresa: true, clienteTel: true, precio: true,
      vehiculo: { select: { patente: true, marca: true, modelo: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const totalFact = viajes
    .filter((v) => v.estado === "FACTURADO" || v.estado === "COBRADO")
    .reduce((sum, v) => sum + (v.precio ?? 0), 0);

  return (
    <PageContainer>
      <PageHeader
        title="Viajes"
        description={
          <>
            {viajes.length} registros · Facturado/Cobrado:{" "}
            <span className="font-semibold text-navy-light">${totalFact.toLocaleString("es-AR")}</span>
          </>
        }
        actions={
          <>
            <ActionLink href="/api/viajes/export" variant="secondary" prefetch={false} className="hidden sm:inline-flex">
              <Download aria-hidden /> Exportar CSV
            </ActionLink>
            <ActionLink href="/admin/viajes/nuevo" variant="secondary" size="md">
              <Plus aria-hidden /> Cargar a mano
            </ActionLink>
            <ActionLink href={NUEVO_VIAJE_HREF} size="md">
              <Mic aria-hidden /> Nuevo viaje
            </ActionLink>
          </>
        }
      />
      <ViajesTable viajes={viajes} />
    </PageContainer>
  );
}
