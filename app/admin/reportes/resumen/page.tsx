import { requireSession } from "@/lib/require-session";
import { resumenMensual } from "@/lib/reportes";
import { fechaCsv, mesActual, nombreMes, parseMes } from "@/lib/reportes-calculo";
import { ESTADO_VIAJE_LABELS, TIPOS_GASTO } from "@/lib/constants";
import { TIPOS_MANTENIMIENTO } from "@/lib/mantenimiento-calculo";
import { TRAMOS } from "@/lib/cuenta-corriente-calculo";
import { PageContainer } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import ImprimirBoton from "@/components/admin/imprimir-boton";
import ReportesMes from "@/components/admin/reportes-mes";

export const dynamic = "force-dynamic";

const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

// Al imprimir solo se ve la hoja (#resumen-hoja), en A4: se ocultan sidebar, breadcrumb y controles.
const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 14mm; }
  body * { visibility: hidden !important; }
  #resumen-hoja, #resumen-hoja * { visibility: visible !important; }
  #resumen-hoja { position: absolute; left: 0; top: 0; width: 100%; border: 0 !important; box-shadow: none !important; padding: 0 !important; font-size: 10.5pt; }
  #resumen-hoja section { break-inside: avoid; }
  html, body { background: #fff !important; }
}
`;

const th = "py-1.5 pr-3 text-left text-[10px] font-semibold uppercase tracking-wider text-acero";
const td = "py-1.5 pr-3 align-top";
const num = "text-right tabular-nums whitespace-nowrap";

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 border-b border-navy/15 pb-1 font-heading text-sm font-bold uppercase tracking-wider text-navy">{titulo}</h2>
      {children}
    </section>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "pos" | "neg" }) {
  return (
    <div className="rounded-lg border border-navy/10 p-3">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-acero">{label}</div>
      <div className={`mt-1 font-heading text-lg font-bold tabular-nums ${tone === "pos" ? "text-green-700" : tone === "neg" ? "text-red-600" : "text-navy"}`}>{value}</div>
      {hint && <div className="text-[11px] text-acero">{hint}</div>}
    </div>
  );
}

const Vacio = ({ texto }: { texto: string }) => <p className="text-sm text-acero">{texto}</p>;

export default async function ResumenMensualPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const mes = parseMes(sp.mes) ?? mesActual();
  const hoy = new Date();
  const r = await resumenMensual(mes, hoy);
  const m = r.margen;

  return (
    <PageContainer className="max-w-4xl">
      <style>{PRINT_CSS}</style>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <ActionLink href={`/admin/reportes?mes=${mes.clave}`} variant="ghost">← Reportes</ActionLink>
        <div className="flex flex-wrap items-center gap-2">
          <ReportesMes mes={mes} ruta="/admin/reportes/resumen" />
          <ImprimirBoton />
        </div>
      </div>

      <article id="resumen-hoja" className="rounded-xl border border-navy/10 bg-white p-6 text-navy shadow-sm sm:p-8">
        <header className="flex items-start justify-between gap-6 border-b-2 border-oro pb-3">
          <div>
            <p className="font-heading text-2xl font-bold tracking-tight">Oro Blanco</p>
            <p className="text-xs text-acero">Transporte y Logística · CUIT 30-71818840-3</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-acero">Resumen mensual de gestión</p>
            <p className="font-heading text-lg font-bold capitalize">{nombreMes(mes)}</p>
            <p className="text-[11px] text-acero">Generado el {hoy.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}</p>
          </div>
        </header>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4">
          <Kpi label="Facturado (neto)" value={pesos(r.facturado.neto)} hint={`${pesos(r.facturado.total)} con IVA · ${r.facturado.cantidad} cbte.`} />
          <Kpi label="Cobrado" value={pesos(r.cobrado.total)} hint={`${r.cobrado.cantidad} cobro(s)`} />
          <Kpi label="Egresos" value={pesos(m.egresos)} hint="Gastos + liquid./mant. sin gasto" />
          <Kpi
            label="Margen"
            value={pesos(m.margen)}
            hint={m.margenPct === null ? "Sin facturación" : `${m.margenPct.toLocaleString("es-AR")} % del neto`}
            tone={m.margen >= 0 ? "pos" : "neg"}
          />
        </div>

        <div className="grid gap-x-8 sm:grid-cols-2 print:grid-cols-2">
          <Seccion titulo={`Viajes del mes (${r.viajes.total})`}>
            <table className="w-full text-sm">
              <tbody>
                {r.viajes.porEstado.map((e) => (
                  <tr key={e.estado} className={e.cantidad ? "" : "text-acero/60"}>
                    <td className={td}>{ESTADO_VIAJE_LABELS[e.estado] ?? e.estado}</td>
                    <td className={`${td} ${num}`}>{e.cantidad}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Seccion>

          <Seccion titulo="Gastos por categoría">
            {r.gastos.porCategoria.length === 0 ? (
              <Vacio texto="Sin gastos cargados en el mes." />
            ) : (
              <table className="w-full text-sm">
                <tbody>
                  {r.gastos.porCategoria.map((g) => (
                    <tr key={g.tipo}>
                      <td className={td}>{TIPOS_GASTO[g.tipo] ?? g.tipo} <span className="text-xs text-acero">({g.cantidad})</span></td>
                      <td className={`${td} ${num}`}>{pesos(g.monto)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-navy/15 font-semibold">
                    <td className={td}>Total</td>
                    <td className={`${td} ${num}`}>{pesos(r.gastos.total)}</td>
                  </tr>
                </tbody>
              </table>
            )}
          </Seccion>
        </div>

        <Seccion titulo="Margen del mes">
          <table className="w-full text-sm">
            <tbody>
              <tr><td className={td}>Facturado neto (sin IVA, NC restan)</td><td className={`${td} ${num}`}>{pesos(r.facturado.neto)}</td></tr>
              <tr><td className={td}>− Gastos del mes (incluye liquidaciones y mantenimientos registrados como gasto)</td><td className={`${td} ${num}`}>{pesos(r.gastos.total)}</td></tr>
              {m.liqSinGasto > 0 && <tr><td className={td}>− Liquidaciones pagadas sin gasto registrado</td><td className={`${td} ${num}`}>{pesos(m.liqSinGasto)}</td></tr>}
              {m.mantSinGasto > 0 && <tr><td className={td}>− Mantenimientos sin gasto registrado</td><td className={`${td} ${num}`}>{pesos(m.mantSinGasto)}</td></tr>}
              <tr className="border-t border-navy/15 font-semibold">
                <td className={td}>Margen</td>
                <td className={`${td} ${num} ${m.margen >= 0 ? "text-green-700" : "text-red-600"}`}>{pesos(m.margen)}</td>
              </tr>
            </tbody>
          </table>
        </Seccion>

        <Seccion titulo={`Liquidaciones de choferes pagadas (${pesos(r.liquidaciones.total)})`}>
          {r.liquidaciones.filas.length === 0 ? (
            <Vacio texto="No se pagaron liquidaciones en el mes." />
          ) : (
            <table className="w-full text-sm">
              <thead><tr><th className={th}>Chofer</th><th className={th}>Período</th><th className={th}>Pagada</th><th className={`${th} text-right`}>Viajes</th><th className={`${th} text-right`}>Total</th></tr></thead>
              <tbody>
                {r.liquidaciones.filas.map((l) => (
                  <tr key={l.id}>
                    <td className={td}>{l.chofer}</td>
                    <td className={`${td} whitespace-nowrap`}>{fechaCsv(l.desde)} – {fechaCsv(l.hasta)}</td>
                    <td className={`${td} whitespace-nowrap`}>{fechaCsv(l.fechaPago)}</td>
                    <td className={`${td} ${num}`}>{l.viajes}</td>
                    <td className={`${td} ${num}`}>{pesos(l.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Seccion>

        <Seccion titulo={`Mantenimiento de flota (${pesos(r.mantenimiento.total)})`}>
          {r.mantenimiento.filas.length === 0 ? (
            <Vacio texto="Sin mantenimientos registrados en el mes." />
          ) : (
            <table className="w-full text-sm">
              <thead><tr><th className={th}>Fecha</th><th className={th}>Vehículo</th><th className={th}>Tipo</th><th className={th}>Proveedor</th><th className={`${th} text-right`}>Costo</th></tr></thead>
              <tbody>
                {r.mantenimiento.filas.map((x) => (
                  <tr key={x.id}>
                    <td className={`${td} whitespace-nowrap`}>{fechaCsv(x.fecha)}</td>
                    <td className={`${td} font-mono text-xs`}>{x.vehiculo}</td>
                    <td className={td}>{TIPOS_MANTENIMIENTO[x.tipo as keyof typeof TIPOS_MANTENIMIENTO] ?? x.tipo}</td>
                    <td className={td}>{x.proveedor ?? "—"}</td>
                    <td className={`${td} ${num}`}>{x.costo == null ? "—" : pesos(x.costo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Seccion>

        <Seccion titulo={`Deuda de clientes por antigüedad — a hoy (${pesos(r.deuda.total)})`}>
          <div className="grid grid-cols-4 gap-2">
            {TRAMOS.map((t) => (
              <div key={t} className="rounded-lg border border-navy/10 p-2 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-acero">{t} días</div>
                <div className="font-heading text-sm font-bold tabular-nums">{pesos(r.deuda.tramos[t])}</div>
              </div>
            ))}
          </div>
          {r.deuda.deudores.length > 0 && (
            <table className="mt-3 w-full text-sm">
              <thead><tr><th className={th}>Cliente</th>{TRAMOS.map((t) => <th key={t} className={`${th} text-right`}>{t}</th>)}<th className={`${th} text-right`}>Saldo</th></tr></thead>
              <tbody>
                {r.deuda.deudores.map((d) => (
                  <tr key={d.clienteId}>
                    <td className={td}>{d.cliente}</td>
                    {TRAMOS.map((t) => <td key={t} className={`${td} ${num}`}>{d.tramos[t] ? pesos(d.tramos[t]) : "—"}</td>)}
                    <td className={`${td} ${num} font-semibold`}>{pesos(d.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {r.deuda.sinCliente > 0 && (
            <p className="mt-2 text-[11px] text-amber-700">{r.deuda.sinCliente} factura(s) emitida(s) sin cliente asignado no entran en la deuda.</p>
          )}
        </Seccion>

        <Seccion titulo="Top clientes del mes (facturado)">
          {r.topClientes.length === 0 ? (
            <Vacio texto="Sin facturación emitida en el mes." />
          ) : (
            <table className="w-full text-sm">
              <thead><tr><th className={th}>#</th><th className={th}>Cliente</th><th className={th}>CUIT</th><th className={`${th} text-right`}>Cbtes.</th><th className={`${th} text-right`}>Neto</th><th className={`${th} text-right`}>Total</th></tr></thead>
              <tbody>
                {r.topClientes.map((c, i) => (
                  <tr key={c.clave}>
                    <td className={td}>{i + 1}</td>
                    <td className={td}>{c.nombre || "—"}</td>
                    <td className={`${td} font-mono text-xs`}>{c.cuit}</td>
                    <td className={`${td} ${num}`}>{c.comprobantes}</td>
                    <td className={`${td} ${num}`}>{pesos(c.neto)}</td>
                    <td className={`${td} ${num} font-semibold`}>{pesos(c.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Seccion>

        <footer className="mt-6 border-t border-navy/10 pt-2 text-[10px] text-acero">
          Facturado: comprobantes emitidos del mes sin homologación. Cobrado: cobros con fecha en el mes. Viajes: por fecha del
          viaje (o de alta si no tiene). La deuda se calcula al día de hoy, no al cierre del mes.
        </footer>
      </article>
    </PageContainer>
  );
}
