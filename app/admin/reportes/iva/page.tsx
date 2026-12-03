import { Download } from "lucide-react";
import { requireSession } from "@/lib/require-session";
import { librosIva } from "@/lib/reportes";
import { fechaCsv, mesActual, nombreMes, parseMes, type FilaIva, type LibroIva, type TotalesIva } from "@/lib/reportes-calculo";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatCard } from "@/components/ui/stat-card";
import { TableShell, tableCls, tbodyCls, tdCls, TableHead } from "@/components/ui/table-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { actionClass } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import ReportesMes from "@/components/admin/reportes-mes";

export const dynamic = "force-dynamic";

const pesos = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2, maximumFractionDigits: 2 });

const num = "text-right tabular-nums whitespace-nowrap";
const HEADERS = [
  "Fecha", "Tipo", "PV-Número", "CUIT", "Razón social",
  { label: "Neto", className: "text-right" }, { label: "IVA", className: "text-right" },
  { label: "Otros", className: "text-right" }, { label: "Total", className: "text-right" },
];

function Libro({ titulo, libro, mes, datos }: { titulo: string; libro: LibroIva; mes: string; datos: { filas: FilaIva[]; totales: TotalesIva } }) {
  const t = datos.totales;
  return (
    <section className="space-y-2">
      <PanelHeader
        title={titulo}
        description={`${t.cantidad} comprobante(s). Las notas de crédito restan.`}
        action={
          <a href={`/api/reportes/iva?mes=${mes}&libro=${libro}&formato=csv`} className={actionClass("secondary", "sm")} download>
            <Download aria-hidden /> CSV
          </a>
        }
        className="mb-0"
      />
      {datos.filas.length === 0 ? (
        <EmptyState compact title="Sin comprobantes en el mes" className="rounded-xl border border-navy/8 bg-white" />
      ) : (
        <TableShell>
          <table className={tableCls}>
            <TableHead headers={HEADERS} />
            <tbody className={tbodyCls}>
              {datos.filas.map((f) => (
                <tr key={f.id} className={f.notaCredito ? "bg-red-50/40" : undefined}>
                  <td className={`${tdCls} whitespace-nowrap`}>{fechaCsv(f.fecha)}</td>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    {f.notaCredito ? <Pill tone="danger">{f.tipo}</Pill> : f.tipo}
                  </td>
                  <td className={`${tdCls} font-mono text-xs whitespace-nowrap`}>{f.comprobante}</td>
                  <td className={`${tdCls} font-mono text-xs whitespace-nowrap`}>{f.cuit}</td>
                  <td className={tdCls}>{f.razonSocial}</td>
                  <td className={`${tdCls} ${num}`}>{pesos(f.montoNeto)}</td>
                  <td className={`${tdCls} ${num}`}>{pesos(f.iva)}</td>
                  <td className={`${tdCls} ${num}`}>{pesos(f.otrosTributos)}</td>
                  <td className={`${tdCls} ${num} font-semibold`}>{pesos(f.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-navy/10 bg-blanco font-semibold text-navy">
                <td className={tdCls} colSpan={5}>Totales</td>
                <td className={`${tdCls} ${num}`}>{pesos(t.neto)}</td>
                <td className={`${tdCls} ${num}`}>{pesos(t.iva)}</td>
                <td className={`${tdCls} ${num}`}>{pesos(t.otros)}</td>
                <td className={`${tdCls} ${num}`}>{pesos(t.total)}</td>
              </tr>
            </tfoot>
          </table>
        </TableShell>
      )}
    </section>
  );
}

export default async function LibroIvaPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const mes = parseMes(sp.mes) ?? mesActual();
  const { ventas, compras, posicion } = await librosIva(mes);
  const aPagar = posicion.saldoTecnico > 0;

  return (
    <PageContainer>
      <PageHeader
        title="Libro IVA"
        description={<>Ventas y compras de <span className="font-semibold text-navy">{nombreMes(mes)}</span> · sin comprobantes de homologación (prueba ARCA)</>}
        actions={<ReportesMes mes={mes} ruta="/admin/reportes/iva" />}
      />
      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="Débito fiscal (IVA ventas)" value={pesos(posicion.debitoFiscal)} />
          <StatCard label="Crédito fiscal (IVA compras)" value={pesos(posicion.creditoFiscal)} />
          <StatCard
            label="Saldo técnico del mes"
            value={pesos(Math.abs(posicion.saldoTecnico))}
            hint={posicion.saldoTecnico === 0 ? "Sin saldo" : aPagar ? "A pagar" : "Saldo a favor"}
            tone={aPagar ? "negative" : posicion.saldoTecnico < 0 ? "positive" : "default"}
          />
        </div>
        <Libro titulo="Libro IVA Ventas" libro="ventas" mes={mes.clave} datos={ventas} />
        <Libro titulo="Libro IVA Compras" libro="compras" mes={mes.clave} datos={compras} />
        <Panel className="text-xs text-acero">
          El saldo técnico es débito − crédito fiscal del mes. No incluye saldos a favor de meses anteriores, retenciones
          ni percepciones: es una referencia para el contador, no la DDJJ. Las compras dependen de que las facturas
          recibidas estén importadas (Facturas → Importar).
        </Panel>
      </div>
    </PageContainer>
  );
}
