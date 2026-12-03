import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import ViajeForm from "@/components/admin/viaje-form";
import GpsMap from "@/components/admin/gps-map";
import FacturarViaje from "@/components/admin/facturar-viaje";
import { MOVIMIENTO_EIR_LABELS } from "@/lib/constants";
import { fechaAR } from "@/lib/imagen-cliente";

export default async function EditarViajePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [viaje, vehiculos, facturasVinculadas, facturasDisponibles, eirs, pesadas] = await Promise.all([
    prisma.viaje.findUnique({ where: { id }, include: { clienteRel: { select: { nombre: true, empresa: true } } } }),
    prisma.vehiculo.findMany({
      where: { activo: true },
      select: { id: true, patente: true, marca: true, modelo: true },
      orderBy: { patente: "asc" },
    }),
    prisma.factura.findMany({
      where: { viajeId: id },
      select: { id: true, tipo: true, puntoVenta: true, numero: true, total: true, viajeId: true },
      orderBy: { fecha: "asc" },
    }),
    prisma.factura.findMany({
      where: { viajeId: null },
      select: { id: true, tipo: true, puntoVenta: true, numero: true, total: true, viajeId: true },
      orderBy: { fecha: "desc" },
      take: 200,
    }),
    prisma.eIR.findMany({
      where: { viajeId: id },
      select: { id: true, numeroEIR: true, fecha: true, movimiento: true, contenedorNum: true, revisado: true },
      orderBy: { fecha: "desc" },
    }),
    prisma.ticketPesada.findMany({
      where: { viajeId: id },
      select: { id: true, numeroTicket: true, fecha: true, pesoBruto: true, pesoNeto: true, balanza: true, revisado: true },
      orderBy: { fecha: "desc" },
    }),
  ]);
  if (!viaje) notFound();

  return (
    <div className="p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#0F1A2E]">Editar viaje</h1>
        <p className="text-[#4A5568] text-sm mt-1">
          {viaje.origen} → {viaje.destino} · {viaje.empresa?.trim() || viaje.cliente}
        </p>
      </div>
      <ViajeForm viaje={viaje} vehiculos={vehiculos} facturasVinculadas={facturasVinculadas} facturasDisponibles={facturasDisponibles} />
      <div className="mt-6 max-w-2xl">
        <FacturarViaje viajeId={viaje.id} />
      </div>

      <div className="mt-6 space-y-6 max-w-2xl">
        {/* EIRs del viaje */}
        <section className="bg-white rounded-xl border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-[#4A5568] uppercase tracking-wider">EIRs del viaje</p>
            <Link
              href={`/admin/eirs/nuevo?viajeId=${viaje.id}`}
              className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-3 py-1.5 rounded hover:bg-[#E8C96A] transition-colors"
            >
              + Cargar EIR
            </Link>
          </div>
          {eirs.length === 0 ? (
            <p className="text-xs text-[#4A5568]">Todavía no hay EIRs cargados para este viaje.</p>
          ) : (
            <ul className="divide-y divide-gray-50">
              {eirs.map((e) => (
                <li key={e.id}>
                  <Link
                    href={`/admin/eirs/${e.id}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm hover:bg-gray-50 rounded px-1 -mx-1"
                  >
                    <span className="text-[#4A5568] text-xs w-32">{fechaAR(e.fecha)}</span>
                    <span className="font-mono text-[#0F1A2E]">{e.contenedorNum ?? "—"}</span>
                    <span className="text-xs text-[#4A5568]">{MOVIMIENTO_EIR_LABELS[e.movimiento] ?? e.movimiento}</span>
                    <span className="text-xs text-[#4A5568]">{e.numeroEIR ? `EIR ${e.numeroEIR}` : "sin nro."}</span>
                    {!e.revisado && (
                      <span className="ml-auto text-[10px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                        sin revisar
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Tickets de pesada */}
        <section className="bg-white rounded-xl border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-[#4A5568] uppercase tracking-wider">Tickets de pesada</p>
            <Link
              href={`/admin/pesadas/nuevo?viajeId=${viaje.id}`}
              className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-3 py-1.5 rounded hover:bg-[#E8C96A] transition-colors"
            >
              + Cargar ticket
            </Link>
          </div>
          {pesadas.length === 0 ? (
            <p className="text-xs text-[#4A5568]">Todavía no hay tickets de pesada para este viaje.</p>
          ) : (
            <ul className="divide-y divide-gray-50">
              {pesadas.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/admin/pesadas/${p.id}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm hover:bg-gray-50 rounded px-1 -mx-1"
                  >
                    <span className="text-[#4A5568] text-xs w-32">{fechaAR(p.fecha)}</span>
                    <span className="text-[#0F1A2E]">
                      {p.pesoBruto != null ? `${p.pesoBruto.toLocaleString("es-AR")} kg bruto` : "—"}
                    </span>
                    {p.pesoNeto != null && (
                      <span className="text-xs text-[#4A5568]">{p.pesoNeto.toLocaleString("es-AR")} kg neto</span>
                    )}
                    <span className="text-xs text-[#4A5568]">{p.numeroTicket ? `Ticket ${p.numeroTicket}` : "sin nro."}</span>
                    {!p.revisado && (
                      <span className="ml-auto text-[10px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                        sin revisar
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* GPS */}
        <section className="bg-white rounded-xl border border-gray-100 p-5">
          <p className="text-xs font-semibold text-[#4A5568] uppercase tracking-wider mb-3">Seguimiento GPS</p>
          <GpsMap viajeId={viaje.id} />
        </section>
      </div>
    </div>
  );
}
