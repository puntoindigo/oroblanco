import { prisma } from "@/lib/prisma";
import { AlarmClock, ScanText, Upload } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import DocumentosTable from "@/components/admin/documentos-table";
import { labelTipo } from "@/lib/vencimientos";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";


export default async function DocumentosPage() {
  await requireSession();
  const rawDocs = await prisma.documento.findMany({
    include: {
      empleado: { select: { nombre: true, apellido: true } },
      vehiculo: { select: { patente: true, modelo: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const documentos = rawDocs.map((d) => ({
    ...d,
    // La URL del Blob privado no viaja al cliente: la tabla solo necesita saber si hay archivo
    // (se sirve por /api/documentos/[id]/archivo con sesión).
    archivoUrl: d.archivoUrl ? "privado" : null,
    fecha: d.fecha ? d.fecha.toISOString() : null,
    vencimiento: d.vencimiento ? d.vencimiento.toISOString() : null,
    createdAt: d.createdAt.toISOString(),
  }));

  const byTipo = documentos.reduce<Record<string, number>>((acc, d) => {
    acc[d.tipo] = (acc[d.tipo] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <PageContainer>
      <PageHeader
        title="Documentos"
        description={
          <>
            {documentos.length} archivos ·{" "}
            {Object.entries(byTipo)
              .map(([t, c]) => `${labelTipo(t)}: ${c}`)
              .join(" · ")}
          </>
        }
        actions={
          <>
            <ActionLink href="/admin/vencimientos" variant="secondary">
              <AlarmClock aria-hidden /> Vencimientos
            </ActionLink>
            <ActionLink href="/admin/documentos/leer" variant="secondary">
              <ScanText aria-hidden /> Leer póliza / VTV con IA
            </ActionLink>
            <ActionLink href="/admin/documentos/nuevo">
              <Upload aria-hidden /> Cargar documento
            </ActionLink>
          </>
        }
      />
      <DocumentosTable documentos={documentos} />
    </PageContainer>
  );
}
