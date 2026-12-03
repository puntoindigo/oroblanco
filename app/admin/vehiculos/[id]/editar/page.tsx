import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import VehiculoForm from "@/components/admin/vehiculo-form";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/require-session";

type Props = { params: Promise<{ id: string }> };

export default async function EditarVehiculoPage({ params }: Props) {
  await requireSession();
  const { id } = await params;
  const vehiculo = await prisma.vehiculo.findUnique({ where: { id } });
  if (!vehiculo) notFound();

  return (
    <PageContainer>
      <PageHeader
        title="Editar vehículo"
        description={<span className="font-mono">{vehiculo.patente} · {vehiculo.marca} {vehiculo.modelo}</span>}
      />
      <VehiculoForm vehiculo={vehiculo} />
    </PageContainer>
  );
}
