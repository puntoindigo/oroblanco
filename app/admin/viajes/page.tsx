import { prisma } from "@/lib/prisma";
import { Download, Plus } from "lucide-react";
import { NUEVO_VIAJE_HREF } from "@/lib/admin-nav";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import ViajesTable from "@/components/admin/viajes-table";
import { AccionPrincipal } from "@/components/admin/accion-principal";
import { requireSession } from "@/lib/require-session";
import { puedeVerPlata } from "@/lib/permisos";
import { verArchivados, whereListadoViajes } from "@/lib/viajes-archivo";

export const dynamic = "force-dynamic";

export default async function ViajesPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; periodo?: string; archivados?: string }>;
}) {
  const session = await requireSession();
  const sp = await searchParams;
  // Los archivados (lib/viajes-archivo.ts) solo se ven con el chip "Archivados" (?archivados=1).
  const archivados = verArchivados(sp.archivados);
  const [viajes, cantArchivados] = await Promise.all([
    prisma.viaje.findMany({
      where: whereListadoViajes(archivados),
      select: {
        id: true, numero: true, estado: true, fecha: true, origen: true, destino: true,
        tipoCarga: true, cliente: true, empresa: true, clienteTel: true, precio: true,
        archivadoMotivo: true,
        vehiculo: { select: { patente: true, marca: true, modelo: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.viaje.count({ where: whereListadoViajes(true) }),
  ]);

  return (
    <PageContainer>
      <PageHeader
        title="Viajes"
        description={archivados ? `${viajes.length} archivados` : `${viajes.length} registros`}
        actions={
          <>
            <ActionLink href="/api/viajes/export" variant="secondary" prefetch={false} className="hidden sm:inline-flex">
              <Download aria-hidden /> Exportar CSV
            </ActionLink>
            <ActionLink href="/admin/viajes/nuevo" variant="secondary" size="md">
              <Plus aria-hidden /> Cargar a mano
            </ActionLink>
            {/* En el celular lo cubre el botón central de la barra inferior (mismo destino). */}
            <AccionPrincipal href={NUEVO_VIAJE_HREF} label="Viaje" soloDesktop />
          </>
        }
      />
      <ViajesTable
        viajes={viajes}
        estado={sp.estado}
        periodo={sp.periodo}
        archivados={archivados}
        cantArchivados={cantArchivados}
        verPrecios={puedeVerPlata(session)}
      />
    </PageContainer>
  );
}
