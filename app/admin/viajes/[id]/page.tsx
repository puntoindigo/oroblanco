import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import ViajeForm from "@/components/admin/viaje-form";
import GpsMap from "@/components/admin/gps-map";
import FacturarViaje from "@/components/admin/facturar-viaje";
import { ESTADO_VIAJE_COLORS, ESTADO_VIAJE_LABELS, MOVIMIENTO_EIR_LABELS } from "@/lib/constants";
import type { LucideIcon } from "lucide-react";
import { MapPin, PackageCheck, Plus, Receipt, Route, Scale } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { ActionLink } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { fechaAR } from "@/lib/imagen-cliente";
import { requireSession } from "@/lib/require-session";
import { formatNumeroViaje } from "@/lib/viaje-numero";
import { puedeVerPlata } from "@/lib/permisos";
import { ArchivarViaje, BandaArchivado } from "@/components/admin/viaje-archivo";

export default async function EditarViajePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  // Precio y facturación del viaje: dato operativo, pero solo con acceso a Plata (lib/permisos.ts).
  const verPlata = puedeVerPlata(session);
  const { id } = await params;
  const [viaje, vehiculos, facturasVinculadas, facturasDisponibles, eirs, pesadas] = await Promise.all([
    prisma.viaje.findUnique({ where: { id }, include: { clienteRel: { select: { nombre: true, empresa: true } } } }),
    prisma.vehiculo.findMany({
      where: { activo: true },
      select: { id: true, patente: true, marca: true, modelo: true },
      orderBy: { patente: "asc" },
    }),
    // Por Factura.viajeId o por el puente FacturaViaje (una factura de varios viajes); un solo query, sin duplicados.
    prisma.factura.findMany({
      where: { OR: [{ viajeId: id }, { viajes: { some: { viajeId: id } } }] },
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

  const titulo = `${viaje.origen} → ${viaje.destino}`;
  const cliente = viaje.empresa?.trim() || viaje.cliente;
  const secciones = [
    { id: "datos", label: "Datos" },
    { id: "eirs", label: "EIRs", n: eirs.length },
    { id: "pesadas", label: "Pesadas", n: pesadas.length },
    { id: "gps", label: "GPS" },
    ...(verPlata ? [{ id: "facturacion", label: "Facturación", n: facturasVinculadas.length }] : []),
  ];

  return (
    <PageContainer className="max-w-5xl">
      <PageHeader
        title={titulo}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold text-navy">{formatNumeroViaje(viaje.numero)}</span>
            <Pill className={ESTADO_VIAJE_COLORS[viaje.estado]}>{ESTADO_VIAJE_LABELS[viaje.estado] ?? viaje.estado}</Pill>
            <span>{cliente}</span>
            {viaje.contenedorNum && <span className="font-mono text-xs">{viaje.contenedorNum}</span>}
          </span>
        }
        actions={viaje.archivado ? undefined : <ArchivarViaje id={viaje.id} />}
      />

      {viaje.archivado && (
        <BandaArchivado
          id={viaje.id}
          motivo={viaje.archivadoMotivo}
          origen={viaje.origen}
          destino={viaje.destino}
          fecha={viaje.fecha}
        />
      )}

      {/* Navegación por anclas: fija bajo el header móvil, scroll horizontal si no entra. */}
      <nav
        aria-label="Secciones del viaje"
        className="sticky top-14 z-20 -mx-4 mb-5 border-b border-navy/8 bg-blanco/95 px-4 backdrop-blur sm:-mx-6 sm:px-6 md:top-0 lg:-mx-8 lg:px-8"
      >
        <ul className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
          {secciones.map((s) => (
            <li key={s.id} className="shrink-0">
              <a
                href={`#${s.id}`}
                className="inline-flex items-center gap-1.5 border-b-2 border-transparent px-3 py-3 text-sm font-medium text-acero transition-colors hover:border-oro hover:text-navy"
              >
                {s.label}
                {s.n !== undefined && s.n > 0 && (
                  <span className="rounded-full bg-navy/8 px-1.5 text-[11px] font-semibold tabular-nums text-navy-light">{s.n}</span>
                )}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="space-y-8">
        {/* Datos del viaje (incluye facturas vinculadas) */}
        <section id="datos" className="scroll-mt-32 md:scroll-mt-16">
          <SeccionTitulo icon={Route} titulo="Datos del viaje" />
          <ViajeForm
            viaje={viaje}
            vehiculos={vehiculos}
            facturasVinculadas={facturasVinculadas}
            facturasDisponibles={facturasDisponibles}
            verPrecios={verPlata}
          />
        </section>

        {/* EIRs del viaje */}
        <section id="eirs" className="scroll-mt-32 md:scroll-mt-16">
          <SeccionTitulo
            icon={PackageCheck}
            titulo="EIRs del viaje"
            action={
              <ActionLink href={`/admin/eirs/nuevo?viajeId=${viaje.id}`}>
                <Plus aria-hidden /> Cargar EIR
              </ActionLink>
            }
          />
          <Panel padded={false} className="max-w-3xl">
            {eirs.length === 0 ? (
              <EmptyState compact icon={PackageCheck} title="Sin EIRs" description="Todavía no hay EIRs cargados para este viaje." />
            ) : (
              <ul className="divide-y divide-navy/5">
                {eirs.map((e) => (
                  <li key={e.id}>
                    <Link
                      href={`/admin/eirs/${e.id}`}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-blanco"
                    >
                      <span className="w-32 text-xs text-acero">{fechaAR(e.fecha)}</span>
                      <span className="font-mono text-navy">{e.contenedorNum ?? "—"}</span>
                      <span className="text-xs text-acero">{MOVIMIENTO_EIR_LABELS[e.movimiento] ?? e.movimiento}</span>
                      <span className="text-xs text-acero">{e.numeroEIR ? `EIR ${e.numeroEIR}` : "sin nro."}</span>
                      {!e.revisado && (
                        <Pill tone="warning" className="ml-auto">sin revisar</Pill>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>

        {/* Tickets de pesada */}
        <section id="pesadas" className="scroll-mt-32 md:scroll-mt-16">
          <SeccionTitulo
            icon={Scale}
            titulo="Tickets de pesada"
            action={
              <ActionLink href={`/admin/pesadas/nuevo?viajeId=${viaje.id}`}>
                <Plus aria-hidden /> Cargar ticket
              </ActionLink>
            }
          />
          <Panel padded={false} className="max-w-3xl">
            {pesadas.length === 0 ? (
              <EmptyState compact icon={Scale} title="Sin tickets" description="Todavía no hay tickets de pesada para este viaje." />
            ) : (
              <ul className="divide-y divide-navy/5">
                {pesadas.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/admin/pesadas/${p.id}`}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-blanco"
                    >
                      <span className="w-32 text-xs text-acero">{fechaAR(p.fecha)}</span>
                      <span className="tabular-nums text-navy">
                        {p.pesoBruto != null ? `${p.pesoBruto.toLocaleString("es-AR")} kg bruto` : "—"}
                      </span>
                      {p.pesoNeto != null && (
                        <span className="text-xs tabular-nums text-acero">{p.pesoNeto.toLocaleString("es-AR")} kg neto</span>
                      )}
                      <span className="text-xs text-acero">{p.numeroTicket ? `Ticket ${p.numeroTicket}` : "sin nro."}</span>
                      {!p.revisado && (
                        <Pill tone="warning" className="ml-auto">sin revisar</Pill>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>

        {/* GPS */}
        <section id="gps" className="scroll-mt-32 md:scroll-mt-16">
          <SeccionTitulo icon={MapPin} titulo="Seguimiento GPS" />
          <Panel className="max-w-3xl">
            <GpsMap viajeId={viaje.id} />
          </Panel>
        </section>

        {/* Facturación electrónica (Plata) */}
        {verPlata && (
        <section id="facturacion" className="scroll-mt-32 md:scroll-mt-16">
          <SeccionTitulo
            icon={Receipt}
            titulo="Facturación"
            description="Las facturas ya emitidas se vinculan en “Datos del viaje”."
          />
          <div className="max-w-3xl">
            <FacturarViaje viajeId={viaje.id} />
          </div>
        </section>
        )}
      </div>
    </PageContainer>
  );
}

function SeccionTitulo({
  icon: Icon,
  titulo,
  description,
  action,
}: {
  icon: LucideIcon;
  titulo: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex max-w-3xl items-end justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-oro/12 text-[#9C7F2E]">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="font-heading text-lg font-semibold text-navy">{titulo}</h2>
          {description && <p className="text-xs text-acero">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
