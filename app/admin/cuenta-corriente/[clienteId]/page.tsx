import { notFound } from "next/navigation";
import { detalleCuenta, TIPOS_COBRO } from "@/lib/cuenta-corriente";
import { pesos, TramosResumen } from "@/components/admin/cuenta-corriente-tabla";
import CuentaCorrienteCobro from "@/components/admin/cuenta-corriente-cobro";
import { Contact, Landmark } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls, tdCls } from "@/components/ui/table-shell";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function CuentaClientePage({ params }: { params: Promise<{ clienteId: string }> }) {
  await requireSession();
  const { clienteId } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(clienteId)) notFound();
  const d = await detalleCuenta(clienteId);
  if (!d) notFound();

  const saldoPositivo = d.resumen.saldo > 0.01;

  return (
    <PageContainer>
      <PageHeader
        title={d.cliente.label}
        description={
          <>
            {d.cliente.cuit ? <span className="font-mono">CUIT {d.cliente.cuit} · </span> : ""}Facturado {pesos(d.resumen.facturado)} · Cobrado {pesos(d.resumen.aplicado)}
            {d.resumen.sinAplicar ? ` · ${pesos(d.resumen.sinAplicar)} cobrado sin aplicar` : ""}
          </>
        }
        actions={
          <ActionLink href={`/admin/clientes/${d.cliente.id}`} variant="secondary">
            <Contact aria-hidden /> Ficha del cliente
          </ActionLink>
        }
      />

      <div className="space-y-5">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,16rem)_1fr]">
          <StatCard
            label="Saldo"
            tone={saldoPositivo ? "dark" : "positive"}
            value={pesos(d.resumen.saldo)}
            hint={saldoPositivo ? "a cobrar" : "al día"}
            icon={Landmark}
          />
          <TramosResumen tramos={d.resumen.tramos} />
        </div>

        <CuentaCorrienteCobro
          clienteId={d.cliente.id}
          tipos={TIPOS_COBRO}
          pendientes={d.pendientes.map((p) => ({
            id: p.id, comprobante: p.comprobante, fecha: p.fecha, pendiente: p.pendiente, dias: p.dias, viaje: p.viaje,
          }))}
        />

        <section>
          <h2 className="mb-3 font-heading text-lg font-semibold text-navy">Movimientos</h2>
          <TableShell>
            <table className={tableCls}>
              <TableHead
                headers={[
                  "Fecha",
                  "Movimiento",
                  { label: "Debe", className: "text-right" },
                  { label: "Haber", className: "text-right" },
                  { label: "Saldo", className: "text-right" },
                ]}
              />
              <tbody className={tbodyCls}>
                {d.movimientos.map((m) => (
                  <tr key={`${m.tipo}-${m.id}`} className={rowCls()}>
                    <td className={cn(tdCls, "whitespace-nowrap text-xs text-acero")}>{new Date(m.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" })}</td>
                    <td className={cn(tdCls, "text-navy")}>
                      {m.descripcion}
                      {m.nota && <div className="text-xs text-amber-700">{m.nota}</div>}
                    </td>
                    <td className={cn(tdCls, "whitespace-nowrap text-right tabular-nums")}>{m.debe ? pesos(m.debe) : ""}</td>
                    <td className={cn(tdCls, "whitespace-nowrap text-right tabular-nums text-green-700")}>{m.haber ? pesos(m.haber) : ""}</td>
                    <td className={cn(tdCls, "whitespace-nowrap text-right font-medium tabular-nums text-navy")}>{pesos(m.saldo)}</td>
                  </tr>
                ))}
                {d.movimientos.length === 0 && (
                  <tr>
                    <td colSpan={5}>
                      <EmptyState compact icon={Landmark} title="Sin movimientos." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </TableShell>
        </section>
      </div>
    </PageContainer>
  );
}
