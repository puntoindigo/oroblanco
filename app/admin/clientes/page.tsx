import { prisma } from "@/lib/prisma";
import { Plus } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import ClientesTable from "@/components/admin/clientes-table";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function ClientesPage() {
  await requireSession();
  const clientes = await prisma.cliente.findMany({
    orderBy: { nombre: "asc" },
    include: {
      _count: { select: { viajes: true } },
      viajes: {
        select: { precio: true },
        where: { precio: { not: null } },
      },
    },
  });

  return (
    <PageContainer>
      <PageHeader
        title="Clientes"
        description={`${clientes.length} cliente${clientes.length !== 1 ? "s" : ""}`}
        actions={
          <ActionLink href="/admin/clientes/nuevo">
            <Plus aria-hidden /> Nuevo cliente
          </ActionLink>
        }
      />
      <ClientesTable clientes={clientes} />
    </PageContainer>
  );
}
