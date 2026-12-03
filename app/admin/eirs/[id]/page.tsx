import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { EirForm } from "@/components/admin/eir-upload";
import { MOVIMIENTO_EIR_LABELS } from "@/lib/constants";
import { fechaAR } from "@/lib/imagen-cliente";
import { viajesParaEir } from "../viajes-opts";

export const dynamic = "force-dynamic";

export default async function EirDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const eir = await prisma.eIR.findUnique({ where: { id } });
  if (!eir) notFound();
  const viajes = await viajesParaEir(eir.viajeId);

  const fotoUrl = `/api/eir/${eir.id}/foto`;

  return (
    <div className="p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#0F1A2E]">
          EIR {eir.numeroEIR ?? "sin número"}
        </h1>
        <p className="text-[#4A5568] text-sm mt-1">
          {fechaAR(eir.fecha)} · {MOVIMIENTO_EIR_LABELS[eir.movimiento] ?? eir.movimiento}
          {eir.contenedorNum && <> · <span className="font-mono">{eir.contenedorNum}</span></>}
          {" · "}cargado por {eir.origen === "chofer" ? "el chofer" : "admin"}
        </p>
      </div>

      {eir.origen === "chofer" && !eir.revisado && (
        <div className="mb-6 max-w-4xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Cargado por el chofer con OCR — revisá los datos y guardá para marcarlo como revisado.
        </div>
      )}

      <div className="grid gap-6 max-w-4xl">
        {eir.archivoUrl ? (
          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-[#4A5568] uppercase tracking-wider">Foto original</p>
              <a href={fotoUrl} target="_blank" rel="noopener" className="text-xs text-[#1E3A5F] hover:underline">
                Abrir en pestaña nueva ↗
              </a>
            </div>
            <a href={fotoUrl} target="_blank" rel="noopener">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fotoUrl} alt="Foto del EIR" className="max-h-[520px] rounded border border-gray-100" />
            </a>
          </div>
        ) : (
          <p className="text-xs text-[#4A5568]">Este EIR no tiene foto guardada.</p>
        )}

        <EirForm
          viajes={viajes}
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
          }}
        />
      </div>
    </div>
  );
}
