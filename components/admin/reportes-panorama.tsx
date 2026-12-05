import Link from "next/link";
import { Download } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { resumenPlata } from "@/lib/reportes";
import { PERIODOS_PLATA, rangoPeriodo, type PeriodoPlata } from "@/lib/reportes-calculo";
import { actionClass } from "@/components/ui/action";
import { FiltroChips } from "@/components/admin/filtro-chips";
import FacturacionChart from "@/components/admin/facturacion-chart";
import { cn } from "@/lib/utils";

// Resumen de Plata: selector de período + Descargar, 4 tarjetas grandes (Facturado, Cobrado, Por cobrar, Gastos),
// margen y facturación por mes. Los números salen de lib/reportes (resumenPlata), igual que el CSV.

const MESES_ES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-AR")}`;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function Tarjeta({ href, titulo, valor, sub, className }: { href: string; titulo: string; valor: number; sub: string; className: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-28 flex-col justify-between rounded-2xl p-4 shadow-[var(--shadow-card)] transition-transform active:scale-[0.98] sm:min-h-36 sm:p-5",
        className
      )}
    >
      <span className="text-sm font-semibold opacity-85">{titulo}</span>
      <span className="mt-2 font-heading text-[1.6rem] leading-none font-bold tracking-tight tabular-nums min-[400px]:text-3xl sm:text-4xl">
        {pesos(valor)}
      </span>
      <span className="mt-1.5 text-xs opacity-75">{sub}</span>
    </Link>
  );
}

export default async function ReportesPanorama({ periodo = "mes", ruta = "/admin/plata" }: { periodo?: PeriodoPlata; ruta?: string }) {
  const [r, facturas] = await Promise.all([
    resumenPlata(rangoPeriodo(periodo)),
    prisma.factura.findMany({ where: { movimiento: "emitida" }, select: { fecha: true, total: true }, orderBy: { fecha: "asc" } }),
  ]);

  const byMonth: Record<string, number> = {};
  for (const f of facturas) {
    const key = `${f.fecha.getUTCFullYear()}-${String(f.fecha.getUTCMonth() + 1).padStart(2, "0")}`;
    byMonth[key] = (byMonth[key] ?? 0) + f.total;
  }
  const chartData = Object.entries(byMonth)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, total]) => ({ key, label: MESES_ES[parseInt(key.slice(5, 7)) - 1], total }));
  const { margen, margenPct } = r.margen;

  return (
    <section aria-label="Resumen de plata" className="mb-6">
      <div className="mb-4 flex items-center gap-2">
        <FiltroChips
          ruta={ruta}
          params={{}}
          param="periodo"
          label="Período"
          tone="navy"
          activo={periodo === "mes" ? "" : periodo}
          chips={PERIODOS_PLATA.map((p) => ({ value: p.id === "mes" ? "" : p.id, label: p.label }))}
          className="mx-0 min-w-0 flex-1 flex-nowrap px-0 sm:flex-wrap"
        />
        <a
          href={`/api/reportes/plata?periodo=${periodo}`}
          className={actionClass("secondary", "md", "h-9 px-3")}
          download
          aria-label="Descargar CSV del período"
        >
          <Download aria-hidden /> <span className="hidden min-[400px]:inline">Descargar</span>
        </a>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tarjeta
          href="/admin/facturas"
          titulo="Facturado"
          valor={r.facturado.total}
          sub={plural(r.facturado.cantidad, "factura", "facturas")}
          className="bg-navy text-white"
        />
        <Tarjeta
          href="/admin/pagos"
          titulo="Cobrado"
          valor={r.cobrado.total}
          sub={plural(r.cobrado.cantidad, "cobro", "cobros")}
          className="bg-green-700 text-white"
        />
        <Tarjeta
          href="/admin/cuenta-corriente"
          titulo="Por cobrar"
          valor={r.porCobrar.total}
          sub={`${plural(r.porCobrar.clientes, "cliente", "clientes")} · a hoy`}
          className="bg-oro text-navy"
        />
        <Tarjeta
          href="/admin/gastos"
          titulo="Gastos"
          valor={r.gastos.total}
          sub={plural(r.gastos.cantidad, "gasto", "gastos")}
          className="bg-red-700 text-white"
        />
      </div>

      <p className="mt-3 flex flex-wrap items-baseline gap-x-2 rounded-xl border border-linea bg-white px-4 py-3 text-sm text-acero">
        <span className="font-semibold text-navy">Margen</span>
        <span className={cn("font-heading text-xl font-bold tabular-nums", margen < 0 ? "text-red-700" : "text-navy")}>{pesos(margen)}</span>
        <span className="text-xs">
          {margenPct != null ? `${Math.round(margenPct)}% · ` : ""}facturado sin IVA − gastos, sueldos y mantenimiento
        </span>
      </p>

      <details className="group card-ob mt-3">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 select-none">
          <span className="text-sm font-semibold text-navy">Facturación por mes</span>
          <span className="inline-block text-xs text-acero transition-transform duration-200 group-open:rotate-180">▼</span>
        </summary>
        <div className="border-t border-linea px-5 pt-4 pb-5">
          <FacturacionChart data={chartData} />
        </div>
      </details>
    </section>
  );
}
