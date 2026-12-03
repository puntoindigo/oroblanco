import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PesadaForm } from "@/components/admin/pesada-upload";
import { fechaAR } from "@/lib/imagen-cliente";
import { flotaYPersonal, viajesParaEir } from "../../eirs/viajes-opts";

export const dynamic = "force-dynamic";

export default async function PesadaDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await prisma.ticketPesada.findUnique({ where: { id }, include: { vehiculo: { select: { patente: true } } } });
  if (!p) notFound();
  const [viajes, { vehiculos }] = await Promise.all([viajesParaEir(p.viajeId), flotaYPersonal(p.vehiculoId, null)]);
  const fotoUrl = `/api/pesadas/${p.id}/foto`;

  return (
    <div className="p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#0F1A2E]">Ticket de pesada {p.numeroTicket ?? "sin número"}</h1>
        <p className="text-[#4A5568] text-sm mt-1">
          {fechaAR(p.fecha)}
          {p.pesoNeto != null && <> · neto {p.pesoNeto.toLocaleString("es-AR")} kg</>}
          {" · "}Camión:{" "}
          {p.vehiculo ? <span className="font-mono">{p.vehiculo.patente}</span> : <span className="text-amber-700">sin vincular</span>}
          {" · "}cargado por {p.origen === "chofer" ? "el chofer" : "admin"}
        </p>
      </div>

      {!p.revisado && (
        <div className="mb-6 max-w-4xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Cargado con OCR sin revisar — revisá los datos y guardá para marcarlo como revisado.
        </div>
      )}

      <div className="grid gap-6 max-w-4xl">
        {p.archivoUrl ? (
          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-[#4A5568] uppercase tracking-wider">Foto original</p>
              <a href={fotoUrl} target="_blank" rel="noopener" className="text-xs text-[#1E3A5F] hover:underline">
                Abrir en pestaña nueva ↗
              </a>
            </div>
            <a href={fotoUrl} target="_blank" rel="noopener">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fotoUrl} alt="Foto del ticket" className="max-h-[520px] rounded border border-gray-100" />
            </a>
          </div>
        ) : (
          <p className="text-xs text-[#4A5568]">Este ticket no tiene foto guardada.</p>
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
    </div>
  );
}
