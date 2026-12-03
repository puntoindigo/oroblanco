import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { fechaAR } from "@/lib/imagen-cliente";
import { clienteLabel } from "@/lib/utils";
import { PageContainer } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import { FormMessage } from "@/components/ui/form";
import ImprimirBoton from "@/components/admin/imprimir-boton";

export const dynamic = "force-dynamic";

const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });

/** Validez de la cotización impresa. */
const DIAS_VALIDEZ = 7;

// Al imprimir solo se ve la hoja (#cotizacion-hoja): se ocultan sidebar, breadcrumb y botones.
const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 16mm; }
  body * { visibility: hidden !important; }
  #cotizacion-hoja, #cotizacion-hoja * { visibility: visible !important; }
  #cotizacion-hoja { position: absolute; left: 0; top: 0; width: 100%; border: 0 !important; box-shadow: none !important; padding: 0 !important; }
  html, body { background: #fff !important; }
}
`;

export default async function CotizacionPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) redirect("/admin/login");

  const { id } = await params;
  const p = await prisma.viaje.findUnique({
    where: { id },
    select: {
      id: true, estado: true, createdAt: true, respondidoAt: true, cliente: true, empresa: true,
      origen: true, destino: true, tipoCarga: true, tipoContenedor: true, pesoVgm: true,
      fechaSolicitud: true, precio: true, precioConIva: true,
      clienteRel: { select: { nombre: true, empresa: true, cuit: true } },
    },
  });
  if (!p) notFound();

  const emitida = new Date();
  const vence = new Date(emitida.getTime() + DIAS_VALIDEZ * 86_400_000);
  const numero = `COT-${p.createdAt.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).replace(/-/g, "")}-${p.id.slice(-5).toUpperCase()}`;
  const neto = p.precio === null ? null : p.precioConIva ? p.precio / 1.21 : p.precio;
  const total = p.precio === null ? null : p.precioConIva ? p.precio : p.precio * 1.21;

  return (
    <PageContainer className="max-w-3xl">
      <style>{PRINT_CSS}</style>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <ActionLink href={`/admin/presupuestos/${p.id}`} variant="ghost">← Volver al presupuesto</ActionLink>
        <ImprimirBoton />
      </div>
      {p.precio === null && (
        <FormMessage tone="warning" className="mb-4">
          Todavía no cargaste el precio: guardá la cotización antes de imprimirla.
        </FormMessage>
      )}
      <p className="mb-4 text-xs text-acero">
        La cotización se descarga o imprime desde acá y la mandás vos. El sistema no la envía por mail ni WhatsApp.
      </p>

      <article id="cotizacion-hoja" className="rounded-xl border border-navy/10 bg-white p-8 text-navy shadow-sm">
        <header className="flex items-start justify-between gap-6 border-b-2 border-oro pb-4">
          <div>
            <p className="font-heading text-2xl font-bold tracking-tight">Oro Blanco</p>
            <p className="text-xs text-acero">Transporte y Logística · Rosario, Santa Fe</p>
            <p className="text-xs text-acero">transporteoroblanco.com · +54 341 382-4798</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-acero">Cotización</p>
            <p className="font-mono text-sm font-semibold">{numero}</p>
            <p className="mt-1 text-xs text-acero">Fecha: {fechaAR(emitida, false)}</p>
            <p className="text-xs text-acero">Válida hasta: {fechaAR(vence, false)}</p>
          </div>
        </header>

        <section className="mt-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-acero">Para</p>
          <p className="text-base font-semibold">
            {p.clienteRel ? clienteLabel(p.clienteRel) : clienteLabel({ nombre: p.cliente, empresa: p.empresa })}
          </p>
          {p.empresa && <p className="text-sm text-acero">At. {p.cliente}</p>}
          {p.clienteRel?.cuit && <p className="text-sm text-acero">CUIT {p.clienteRel.cuit}</p>}
        </section>

        <table className="mt-6 w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-navy/15 text-left text-[11px] uppercase tracking-wider text-acero">
              <th className="py-2 pr-3 font-semibold">Servicio</th>
              <th className="py-2 text-right font-semibold">Importe</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-navy/8 align-top">
              <td className="py-3 pr-3">
                <p className="font-medium">Flete {p.origen} → {p.destino}</p>
                <p className="text-xs text-acero">
                  {[
                    p.tipoCarga,
                    p.tipoContenedor && `Contenedor ${p.tipoContenedor}`,
                    p.pesoVgm && `${p.pesoVgm.toLocaleString("es-AR")} kg`,
                    p.fechaSolicitud && `Fecha estimada ${fechaAR(p.fechaSolicitud, false)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </td>
              <td className="py-3 text-right tabular-nums">{neto === null ? "—" : pesos(neto)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td className="pt-3 pr-3 text-right text-acero">IVA 21%</td>
              <td className="pt-3 text-right tabular-nums">{neto === null || total === null ? "—" : pesos(total - neto)}</td>
            </tr>
            <tr>
              <td className="pt-1 pr-3 text-right font-semibold">Total</td>
              <td className="pt-1 text-right text-lg font-bold tabular-nums">{total === null ? "—" : pesos(total)}</td>
            </tr>
          </tfoot>
        </table>

        <section className="mt-8 space-y-1 text-xs text-acero">
          <p>Cotización válida por {DIAS_VALIDEZ} días desde su emisión, sujeta a disponibilidad de unidades.</p>
          <p>Este documento no es una factura.</p>
        </section>
      </article>
    </PageContainer>
  );
}
