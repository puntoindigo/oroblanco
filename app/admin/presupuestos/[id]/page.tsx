import { notFound, redirect } from "next/navigation";
import { MessageCircle, Phone, Printer } from "lucide-react";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { tarifaSugerida } from "@/lib/tarifas";
import { antiguedad, linkWhatsApp } from "@/lib/presupuestos";
import { clienteLabel } from "@/lib/utils";
import { fechaAR } from "@/lib/imagen-cliente";
import { ESTADO_VIAJE_COLORS, ESTADO_VIAJE_LABELS } from "@/lib/constants";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ActionLink } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import PresupuestoCotizar from "@/components/admin/presupuesto-cotizar";

export const dynamic = "force-dynamic";

function Dato({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-acero">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-navy">{children || "—"}</dd>
    </div>
  );
}

export default async function PresupuestoPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) redirect("/admin/login");

  const { id } = await params;
  const p = await prisma.viaje.findUnique({
    where: { id },
    include: { clienteRel: { select: { id: true, nombre: true, empresa: true, cuit: true } } },
  });
  if (!p) notFound();

  const abierto = p.estado === "PRESUPUESTO";
  const sug = await tarifaSugerida(p.origen, p.destino, p.tipoContenedor, p.tipoCarga, p.fechaSolicitud ?? new Date());
  const wa = linkWhatsApp(p.clienteTel);

  return (
    <PageContainer className="max-w-5xl">
      <PageHeader
        title={`Presupuesto · ${clienteLabel({ nombre: p.cliente, empresa: p.empresa })}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Pill className={ESTADO_VIAJE_COLORS[p.estado]}>{ESTADO_VIAJE_LABELS[p.estado] ?? p.estado}</Pill>
            <span>Recibido {fechaAR(p.createdAt)} ({antiguedad(p.createdAt)})</span>
            {p.respondidoAt && <span>· cotizado {fechaAR(p.respondidoAt)}</span>}
          </span>
        }
        actions={
          <>
            <ActionLink href="/admin/presupuestos" variant="ghost">← Bandeja</ActionLink>
            <ActionLink href={`/admin/presupuestos/${p.id}/cotizacion`} variant="secondary">
              <Printer aria-hidden /> Cotización imprimible
            </ActionLink>
            {!abierto && <ActionLink href={`/admin/viajes/${p.id}`} variant="dark">Ver viaje</ActionLink>}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <Panel>
          <PanelHeader title="Pedido" />
          <dl className="grid grid-cols-2 gap-4">
            <Dato label="Origen">{p.origen}</Dato>
            <Dato label="Destino">{p.destino}</Dato>
            <Dato label="Tipo de carga">{p.tipoCarga}</Dato>
            <Dato label="Contenedor">{p.tipoContenedor}</Dato>
            <Dato label="Peso">{p.pesoVgm ? `${p.pesoVgm.toLocaleString("es-AR")} kg` : null}</Dato>
            <Dato label="Fecha estimada">{p.fechaSolicitud ? fechaAR(p.fechaSolicitud, false) : null}</Dato>
            <Dato label="Origen del pedido">
              {p.trackingToken && abierto ? "Carga manual" : p.utmSource ? `Sitio web (${p.utmSource})` : "Sitio web / admin"}
            </Dato>
          </dl>
          {p.mensaje && (
            <div className="mt-4 rounded-lg bg-blanco p-3 text-sm whitespace-pre-wrap text-navy">{p.mensaje}</div>
          )}
          {p.notas && (
            <div className="mt-3 rounded-lg border border-navy/8 p-3 text-xs whitespace-pre-wrap text-acero">{p.notas}</div>
          )}

          <PanelHeader title="Contacto" className="mt-6" />
          <dl className="grid grid-cols-2 gap-4">
            <Dato label="Nombre">{p.cliente}</Dato>
            <Dato label="Empresa">{p.empresa}</Dato>
            <Dato label="Teléfono">
              {p.clienteTel && (
                <span className="flex flex-wrap items-center gap-3">
                  <a href={`tel:${p.clienteTel.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 hover:underline">
                    <Phone className="size-3.5" aria-hidden /> {p.clienteTel}
                  </a>
                  {wa && (
                    <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-green-700 hover:underline">
                      <MessageCircle className="size-3.5" aria-hidden /> Abrir en mi WhatsApp
                    </a>
                  )}
                </span>
              )}
            </Dato>
            <Dato label="Email">{p.clienteEmail}</Dato>
            <Dato label="Cliente vinculado">
              {p.clienteRel ? clienteLabel(p.clienteRel) + (p.clienteRel.cuit ? ` · CUIT ${p.clienteRel.cuit}` : "") : null}
            </Dato>
          </dl>
        </Panel>

        <Panel>
          <PanelHeader
            title="Cotizar"
            description={abierto ? "Cargá el precio y confirmalo como viaje, o descartalo. Nada se envía al cliente." : "Este presupuesto ya está cerrado."}
          />
          <PresupuestoCotizar
            id={p.id}
            abierto={abierto}
            precio={p.precio}
            precioConIva={p.precioConIva}
            tipoContenedor={p.tipoContenedor}
            clienteTel={p.clienteTel}
            cuit={p.clienteRel?.cuit ?? null}
            clienteVinculado={!!p.clienteRel}
            fecha={p.fechaSolicitud ? p.fechaSolicitud.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }) : ""}
            origen={p.origen}
            destino={p.destino}
            tipoCarga={p.tipoCarga}
            sugerida={sug ? { id: sug.id, precio: sug.precio, precioConIva: sug.precioConIva, tipoContenedor: sug.tipoContenedor, tipoCarga: sug.tipoCarga, origen: sug.origen, destino: sug.destino } : null}
          />
        </Panel>
      </div>
    </PageContainer>
  );
}
