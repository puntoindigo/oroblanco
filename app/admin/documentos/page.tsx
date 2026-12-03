import { prisma } from "@/lib/prisma";
import Link from "next/link";
import DocumentosTable from "@/components/admin/documentos-table";
import { labelTipo } from "@/lib/vencimientos";

export const dynamic = "force-dynamic";


export default async function DocumentosPage() {
  const rawDocs = await prisma.documento.findMany({
    include: {
      empleado: { select: { nombre: true, apellido: true } },
      vehiculo: { select: { patente: true, modelo: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const documentos = rawDocs.map((d) => ({
    ...d,
    fecha: d.fecha ? d.fecha.toISOString() : null,
    vencimiento: d.vencimiento ? d.vencimiento.toISOString() : null,
    createdAt: d.createdAt.toISOString(),
  }));

  const byTipo = documentos.reduce<Record<string, number>>((acc, d) => {
    acc[d.tipo] = (acc[d.tipo] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="p-6 sm:p-8">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
        <h1 className="text-2xl font-bold text-[#0F1A2E]">Documentos</h1>
        <p className="text-[#4A5568] text-sm mt-1">
          {documentos.length} archivos ·{" "}
          {Object.entries(byTipo)
            .map(([t, c]) => `${labelTipo(t)}: ${c}`)
            .join(" · ")}
        </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/vencimientos" className="text-xs border border-gray-200 bg-white text-[#4A5568] px-3 py-2 rounded hover:bg-gray-50">
            Vencimientos
          </Link>
          <Link href="/admin/documentos/nuevo" className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-4 py-2 rounded hover:bg-[#E8C96A]">
            + Cargar documento
          </Link>
        </div>
      </div>
      <DocumentosTable documentos={documentos} />
    </div>
  );
}
