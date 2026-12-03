import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import TarifasAbm from "@/components/admin/tarifas-abm";

export const dynamic = "force-dynamic";

const dia = (d: Date | null) => (d ? d.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }) : "");

export default async function TarifasPage() {
  const s = await getSession();
  if (!s) redirect("/admin/login");

  const tarifas = await prisma.tarifa.findMany({
    orderBy: [{ activo: "desc" }, { origen: "asc" }, { destino: "asc" }, { vigenteDesde: "desc" }],
  });

  return (
    <PageContainer>
      <PageHeader
        title="Tarifario"
        description="Precios de referencia por recorrido. El más específico (contenedor y carga) gana; un campo vacío vale para cualquiera."
        actions={<ActionLink href="/admin/presupuestos" variant="ghost">← Presupuestos</ActionLink>}
      />
      <TarifasAbm
        tarifas={tarifas.map((t) => ({
          id: t.id,
          origen: t.origen,
          destino: t.destino,
          tipoContenedor: t.tipoContenedor,
          tipoCarga: t.tipoCarga,
          precio: t.precio,
          precioConIva: t.precioConIva,
          vigenteDesde: dia(t.vigenteDesde),
          vigenteHasta: dia(t.vigenteHasta),
          notas: t.notas,
          activo: t.activo,
        }))}
        hoy={dia(new Date())}
      />
    </PageContainer>
  );
}
