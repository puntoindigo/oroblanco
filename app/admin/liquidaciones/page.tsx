import Link from "next/link";
import { Plus, ReceiptText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { nombreEmpleado } from "@/lib/liquidaciones";
import { ESTADOS_LIQUIDACION, MODOS_LIQUIDACION, type EstadoLiquidacion, type ModoLiquidacion } from "@/lib/liquidacion-calculo";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import { StatCard } from "@/components/ui/stat-card";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls, tdCls } from "@/components/ui/table-shell";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

const f = (d: Date) => d.toLocaleDateString("es-AR", { timeZone: "UTC" });
const pesos = (n: number) => `$${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Fecha/hora actual corrida a Argentina (UTC-3) para comparar por mes calendario. */
function ahoraAR() {
  return new Date(new Date().getTime() - 3 * 3600_000);
}

export default async function LiquidacionesPage() {
  await requireSession();
  const liquidaciones = await prisma.liquidacion.findMany({
    include: { empleado: { select: { nombre: true, apellido: true } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  const borradores = liquidaciones.filter((l) => l.estado === "borrador");
  const ar = ahoraAR();
  const pagadoMes = liquidaciones
    .filter(
      (l) =>
        l.estado === "pagada" &&
        l.fechaPago &&
        l.fechaPago.getUTCMonth() === ar.getUTCMonth() &&
        l.fechaPago.getUTCFullYear() === ar.getUTCFullYear()
    )
    .reduce((s, l) => s + l.total, 0);

  return (
    <PageContainer>
      <PageHeader
        title="Liquidaciones de choferes"
        description="Viajes del período × monto fijo o % del precio neto, menos adelantos."
        actions={
          <ActionLink href="/admin/liquidaciones/nueva" size="md">
            <Plus /> Nueva liquidación
          </ActionLink>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Borradores" value={borradores.length} hint={pesos(borradores.reduce((s, l) => s + l.total, 0))} />
        <StatCard label="Pagado este mes" value={pesos(pagadoMes)} />
        <StatCard label="Liquidaciones" value={liquidaciones.length} icon={ReceiptText} />
      </div>

      {liquidaciones.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="Todavía no hay liquidaciones"
          description="Elegí un chofer y un período para liquidar sus viajes con EIR recibido, facturados o cobrados."
          action={<ActionLink href="/admin/liquidaciones/nueva">Nueva liquidación</ActionLink>}
        />
      ) : (
        <TableShell>
          <table className={tableCls}>
            <TableHead headers={["Chofer", "Período", "Cálculo", "Viajes", "Subtotal", "Adelantos", "Total", "Estado"]} />
            <tbody className={tbodyCls}>
              {liquidaciones.map((l) => (
                <tr key={l.id} className={rowCls()}>
                  <td className={tdCls}>
                    <Link href={`/admin/liquidaciones/${l.id}`} className="font-semibold text-navy hover:underline">
                      {nombreEmpleado(l.empleado)}
                    </Link>
                  </td>
                  <td className={`${tdCls} whitespace-nowrap text-xs text-acero`}>
                    {f(l.desde)} – {f(l.hasta)}
                  </td>
                  <td className={`${tdCls} text-xs text-acero`}>
                    {MODOS_LIQUIDACION[l.modo as ModoLiquidacion] ?? l.modo}
                    {l.modo === "porcentaje" ? ` (${l.porcentaje}%)` : l.montoPorViaje != null ? ` (${pesos(l.montoPorViaje)})` : ""}
                  </td>
                  <td className={`${tdCls} text-center`}>{l.cantidadViajes}</td>
                  <td className={`${tdCls} whitespace-nowrap`}>{pesos(l.subtotal)}</td>
                  <td className={`${tdCls} whitespace-nowrap text-acero`}>{l.adelantos ? `−${pesos(l.adelantos)}` : "—"}</td>
                  <td className={`${tdCls} whitespace-nowrap font-semibold text-navy`}>{pesos(l.total)}</td>
                  <td className={tdCls}>
                    <Pill tone={l.estado === "pagada" ? "success" : "warning"}>
                      {ESTADOS_LIQUIDACION[l.estado as EstadoLiquidacion] ?? l.estado}
                    </Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      )}
    </PageContainer>
  );
}
