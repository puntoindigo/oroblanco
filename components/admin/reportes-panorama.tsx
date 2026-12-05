import Link from "next/link";
import { Receipt, Route, TrendingUp, Wallet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { calcularRentabilidad, desdePeriodo } from "@/lib/rentabilidad";
import { StatCard } from "@/components/ui/stat-card";
import FacturacionChart from "@/components/admin/facturacion-chart";

// KPIs del mes en curso + facturación por mes. Antes estaban en el Inicio; se mudaron acá porque
// no sirven para decidir qué hacer hoy, sí para mirar cómo viene el negocio.

const MESES_ES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-AR")}`;

export default async function ReportesPanorama() {
  const desdeMes = desdePeriodo("mes");
  const [rent, viajesMes, facturas] = await Promise.all([
    calcularRentabilidad("mes"),
    prisma.viaje.count({
      where: {
        estado: { notIn: ["PRESUPUESTO", "CANCELADO"] },
        OR: [{ fecha: { gte: desdeMes } }, { fecha: null, createdAt: { gte: desdeMes } }],
      },
    }),
    prisma.factura.findMany({ where: { movimiento: "emitida" }, select: { fecha: true, total: true }, orderBy: { fecha: "asc" } }),
  ]);

  const byMonth: Record<string, number> = {};
  for (const f of facturas) {
    const key = `${f.fecha.getFullYear()}-${String(f.fecha.getMonth() + 1).padStart(2, "0")}`;
    byMonth[key] = (byMonth[key] ?? 0) + f.total;
  }
  const chartData = Object.entries(byMonth)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, total]) => ({ key, label: MESES_ES[parseInt(key.slice(5, 7)) - 1], total }));
  const margenPct = rent.totales.ingreso > 0 ? Math.round((rent.totales.margen / rent.totales.ingreso) * 100) : null;

  return (
    <section className="mb-6" aria-labelledby="h-panorama">
      <h2 id="h-panorama" className="mb-3 font-heading text-xl font-bold text-navy">
        Este mes
      </h2>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          tone="dark"
          label="Viajes del mes"
          value={viajesMes}
          hint={`${rent.totales.viajes} facturado${rent.totales.viajes !== 1 ? "s" : ""} o cobrado${rent.totales.viajes !== 1 ? "s" : ""}`}
          icon={Route}
          href="/admin/viajes"
        />
        <StatCard label="Facturado neto" value={pesos(rent.totales.ingreso)} hint="Sin IVA" icon={Receipt} href="/admin/operaciones?tab=rentabilidad&periodo=mes" />
        <StatCard label="Gastos" value={pesos(rent.totales.gastos)} hint="Cargados este mes" icon={Wallet} href="/admin/gastos" />
        <StatCard
          label="Margen"
          value={pesos(rent.totales.margen)}
          hint={margenPct != null ? `${margenPct}% sobre lo facturado` : "Sin facturación este mes"}
          icon={TrendingUp}
          tone={rent.totales.margen < 0 ? "negative" : "default"}
          href="/admin/operaciones?tab=rentabilidad&periodo=mes"
        />
      </div>
      <details className="group card-ob">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 select-none">
          <span className="text-sm font-semibold text-navy">Facturación por mes</span>
          <span className="inline-block text-xs text-acero transition-transform duration-200 group-open:rotate-180">▼</span>
        </summary>
        <div className="border-t border-linea px-5 pt-4 pb-5">
          <FacturacionChart data={chartData} />
          <div className="mt-3 text-right">
            <Link href="/admin/facturas" className="text-xs text-navy-light hover:underline">
              Ver todas las facturas →
            </Link>
          </div>
        </div>
      </details>
    </section>
  );
}
