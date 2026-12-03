import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PesadaForm } from "@/components/admin/pesada-upload";
import { fechaAR } from "@/lib/imagen-cliente";
import { ExternalLink, ImageOff } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { FormMessage } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/empty-state";
import { flotaYPersonal, viajesParaEir } from "../../eirs/viajes-opts";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function PesadaDetallePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const p = await prisma.ticketPesada.findUnique({ where: { id }, include: { vehiculo: { select: { patente: true } } } });
  if (!p) notFound();
  const [viajes, { vehiculos }] = await Promise.all([viajesParaEir(p.viajeId), flotaYPersonal(p.vehiculoId, null)]);
  const fotoUrl = `/api/pesadas/${p.id}/foto`;

  return (
    <PageContainer className="max-w-5xl">
      <PageHeader
        title={`Ticket de pesada ${p.numeroTicket ?? "sin número"}`}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{fechaAR(p.fecha)}</span>
            {p.pesoNeto != null && <span className="tabular-nums">· neto {p.pesoNeto.toLocaleString("es-AR")} kg</span>}
            <span>
              · Camión:{" "}
              {p.vehiculo ? <span className="font-mono text-navy">{p.vehiculo.patente}</span> : <span className="text-amber-700">sin vincular</span>}
            </span>
            <span>· cargado por {p.origen === "chofer" ? "el chofer" : "admin"}</span>
            {p.revisado ? <Pill tone="success">revisado</Pill> : <Pill tone="warning">sin revisar</Pill>}
          </span>
        }
      />

      {!p.revisado && (
        <FormMessage tone="warning" className="mb-5">
          Cargado con OCR sin revisar — revisá los datos y guardá para marcarlo como revisado.
        </FormMessage>
      )}

      <div className="grid gap-5">
        {p.archivoUrl ? (
          <Panel>
            <PanelHeader
              title="Foto original"
              action={
                <a href={fotoUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs font-medium text-navy-light hover:underline">
                  Abrir en pestaña nueva <ExternalLink className="size-3.5" aria-hidden />
                </a>
              }
            />
            <a href={fotoUrl} target="_blank" rel="noopener" className="block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fotoUrl} alt="Foto del ticket" className="max-h-[520px] w-full rounded-lg border border-navy/8 bg-blanco object-contain sm:w-auto" />
            </a>
          </Panel>
        ) : (
          <EmptyState compact icon={ImageOff} title="Sin foto" description="Este ticket no tiene foto guardada." className="rounded-xl border border-dashed border-navy/15 bg-white" />
        )}

        <PesadaForm
          viajes={viajes}
          vehiculos={vehiculos}
          valores={{
            id: p.id,
            numeroTicket: p.numeroTicket,
            fecha: p.fecha.toISOString(),
            pesoBruto: p.pesoBruto,
            tara: p.tara,
            pesoNeto: p.pesoNeto,
            contenedorNum: p.contenedorNum,
            camionPatente: p.camionPatente,
            balanza: p.balanza,
            operador: p.operador,
            observaciones: p.observaciones,
            viajeId: p.viajeId,
            vehiculoId: p.vehiculoId,
          }}
        />
      </div>
    </PageContainer>
  );
}
