import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { EirForm } from "@/components/admin/eir-upload";
import { MOVIMIENTO_EIR_LABELS } from "@/lib/constants";
import { fechaAR } from "@/lib/imagen-cliente";
import { ExternalLink, ImageOff } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { FormMessage } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/empty-state";
import { flotaYPersonal, viajesParaEir } from "../viajes-opts";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function EirDetallePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const eir = await prisma.eIR.findUnique({
    where: { id },
    include: {
      vehiculo: { select: { patente: true } },
      empleado: { select: { nombre: true, apellido: true } },
    },
  });
  if (!eir) notFound();
  const [viajes, { vehiculos, empleados }] = await Promise.all([
    viajesParaEir(eir.viajeId),
    flotaYPersonal(eir.vehiculoId, eir.empleadoId),
  ]);

  const fotoUrl = `/api/eir/${eir.id}/foto`;

  return (
    <PageContainer className="max-w-5xl">
      <PageHeader
        title={`EIR ${eir.numeroEIR ?? "sin número"}`}
        description={
          <div className="space-y-1.5">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Pill tone="navy">{MOVIMIENTO_EIR_LABELS[eir.movimiento] ?? eir.movimiento}</Pill>
              <span>{fechaAR(eir.fecha)}</span>
              {eir.contenedorNum && <span className="font-mono text-navy">{eir.contenedorNum}</span>}
              <span>· cargado por {eir.origen === "chofer" ? "el chofer" : "admin"}</span>
              {eir.revisado ? <Pill tone="success">revisado</Pill> : <Pill tone="warning">sin revisar</Pill>}
            </p>
            <p className="text-xs">
              Camión:{" "}
              {eir.vehiculo ? <span className="font-mono text-navy">{eir.vehiculo.patente}</span> : <span className="text-amber-700">sin vincular</span>}
              {" · "}Chofer:{" "}
              {eir.empleado ? (
                <span className="text-navy">{[eir.empleado.apellido, eir.empleado.nombre].filter(Boolean).join(", ")}</span>
              ) : (
                <span className="text-amber-700">sin vincular</span>
              )}
            </p>
          </div>
        }
      />

      {eir.origen === "chofer" && !eir.revisado && (
        <FormMessage tone="warning" className="mb-5">
          Cargado por el chofer con OCR — revisá los datos y guardá para marcarlo como revisado.
        </FormMessage>
      )}

      <div className="grid gap-5">
        {eir.archivoUrl ? (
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
              <img src={fotoUrl} alt="Foto del EIR" className="max-h-[520px] w-full rounded-lg border border-navy/8 bg-blanco object-contain sm:w-auto" />
            </a>
          </Panel>
        ) : (
          <EmptyState compact icon={ImageOff} title="Sin foto" description="Este EIR no tiene foto guardada." className="rounded-xl border border-dashed border-navy/15 bg-white" />
        )}

        <EirForm
          viajes={viajes}
          vehiculos={vehiculos}
          empleados={empleados}
          valores={{
            id: eir.id,
            numeroEIR: eir.numeroEIR,
            fecha: eir.fecha.toISOString(),
            movimiento: eir.movimiento,
            contenedorNum: eir.contenedorNum,
            tipoContenedor: eir.tipoContenedor,
            tara: eir.tara,
            mgw: eir.mgw,
            armador: eir.armador,
            buque: eir.buque,
            voyageNum: eir.voyageNum,
            booking: eir.booking,
            destino: eir.destino,
            mercaderia: eir.mercaderia,
            precintos: eir.precintos,
            observaciones: eir.observaciones,
            camionPatente: eir.camionPatente,
            choferNombre: eir.choferNombre,
            viajeId: eir.viajeId,
            vehiculoId: eir.vehiculoId,
            empleadoId: eir.empleadoId,
          }}
        />
      </div>
    </PageContainer>
  );
}
