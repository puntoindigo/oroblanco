import { prisma } from "@/lib/prisma";
import { AlarmClock, FilePlus2 } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import DocumentosExplorer from "@/components/admin/documentos-explorer";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function DocumentosPage() {
  await requireSession();
  const [rawDocs, vehiculos, empleados] = await Promise.all([
    prisma.documento.findMany({
      include: {
        empleado: { select: { id: true, nombre: true, apellido: true } },
        vehiculo: { select: { id: true, patente: true, modelo: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.vehiculo.findMany({ select: { id: true, patente: true, marca: true, modelo: true }, orderBy: { patente: "asc" } }),
    prisma.empleado.findMany({ select: { id: true, nombre: true, apellido: true }, orderBy: [{ apellido: "asc" }, { nombre: "asc" }] }),
  ]);

  // La URL del Blob privado no viaja al cliente: el archivo se sirve por /api/documentos/[id]/archivo.
  const documentos = rawDocs.map((d) => ({
    id: d.id,
    tipo: d.tipo,
    nombre: d.nombre,
    emisor: d.emisor,
    numero: d.numero,
    notas: d.notas,
    textoBusqueda: d.textoBusqueda,
    url: d.url,
    tieneArchivo: !!d.archivoUrl,
    fecha: d.fecha ? d.fecha.toISOString() : null,
    vencimiento: d.vencimiento ? d.vencimiento.toISOString() : null,
    createdAt: d.createdAt.toISOString(),
    empleado: d.empleado,
    vehiculo: d.vehiculo,
  }));

  return (
    <PageContainer>
      <PageHeader
        title="Documentos"
        description="Buscá y descargá al toque, o subí archivos y el sistema los clasifica solo."
        actions={
          <>
            <ActionLink href="/admin/vencimientos" variant="secondary">
              <AlarmClock aria-hidden /> Vencimientos
            </ActionLink>
            <ActionLink href="/admin/documentos/nuevo" variant="secondary">
              <FilePlus2 aria-hidden /> Carga manual
            </ActionLink>
          </>
        }
      />
      <DocumentosExplorer
        documentos={documentos}
        vehiculos={vehiculos.map((v) => ({ id: v.id, label: `${v.patente} · ${v.marca} ${v.modelo}`.trim() }))}
        empleados={empleados.map((e) => ({ id: e.id, label: `${e.apellido ? `${e.apellido}, ` : ""}${e.nombre}` }))}
      />
    </PageContainer>
  );
}
