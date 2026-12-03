import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/require-session";
import UsuariosClient from "@/components/admin/usuarios-client";
import { PageContainer, PageHeader } from "@/components/ui/page-header";

export const dynamic = "force-dynamic";

export default async function UsuariosPage() {
  const session = await requireSession();
  const dbUsers = await prisma.adminUser.findMany({ orderBy: { createdAt: "asc" } });

  return (
    <PageContainer>
      <PageHeader title="Usuarios autorizados" description="Solo estas cuentas de Google pueden acceder al panel" />
      <UsuariosClient
        dbUsers={dbUsers}
        currentEmail={session.email}
      />
    </PageContainer>
  );
}
