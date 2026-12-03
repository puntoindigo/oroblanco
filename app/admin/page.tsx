import { requireSession } from "@/lib/require-session";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import {
  AlarmClock,
  ArrowRight,
  Banknote,
  ClipboardList,
  MapPinOff,
  PackageCheck,
  Plus,
  Receipt,
  Route,
  Scale,
  TrendingUp,
  Wallet,
} from "lucide-react";
import FacturacionChart from "@/components/admin/facturacion-chart";
import { resumenVencimientos } from "@/lib/vencimientos-server";
import { alertasMantenimiento } from "@/lib/mantenimiento";
import { calcularRentabilidad, desdePeriodo, resumenAlertas, tarjetasTablero, type TarjetaViaje } from "@/lib/rentabilidad";
import { ESTADO_VIAJE_COLORS, ESTADO_VIAJE_LABELS } from "@/lib/constants";
import { ESTADO_VTO_LABEL, labelTipo, textoDias } from "@/lib/vencimientos";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatCard } from "@/components/ui/stat-card";
import { Pill } from "@/components/ui/pill";
import { ActionLink } from "@/components/ui/action";
import { EmptyState } from "@/components/ui/empty-state";

export const dynamic = "force-dynamic";

const MESES_ES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const MESES_LARGO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** Estados que cuentan como "viaje activo" (en operación, todavía sin cobrar). */
const ACTIVOS = ["PENDIENTE", "EN_CURSO", "EN_TPR", "EIR_RECIBIDO", "FACTURADO"] as const;

const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-AR")}`;

async function getStats() {
  const desdeMes = desdePeriodo("mes");
  const [presupuestos, viajesMes, facturas] = await Promise.all([
    prisma.viaje.count({ where: { estado: "PRESUPUESTO" } }),
    prisma.viaje.count({
      where: {
        estado: { notIn: ["PRESUPUESTO", "CANCELADO"] },
        OR: [{ fecha: { gte: desdeMes } }, { fecha: null, createdAt: { gte: desdeMes } }],
      },
    }),
    prisma.factura.findMany({
      where: { movimiento: "emitida" },
      select: { fecha: true, total: true },
      orderBy: { fecha: "asc" },
    }),
  ]);

  const byMonth: Record<string, number> = {};
  for (const f of facturas) {
    const key = `${f.fecha.getFullYear()}-${String(f.fecha.getMonth() + 1).padStart(2, "0")}`;
    byMonth[key] = (byMonth[key] ?? 0) + f.total;
  }
  const chartData = Object.entries(byMonth)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, total]) => ({ key, label: MESES_ES[parseInt(key.slice(5, 7)) - 1], total }));

  return { presupuestos, viajesMes, chartData, desdeMes };
}

function AlertaGrupo({
  titulo,
  descripcion,
  icon: Icon,
  items,
}: {
  titulo: string;
  descripcion: string;
  icon: typeof MapPinOff;
  items: TarjetaViaje[];
}) {
  return (
    <div className="rounded-lg border border-navy/8 p-3">
      <div className="flex items-center gap-2">
        <span className={`flex size-7 items-center justify-center rounded-md ${items.length ? "bg-red-50 text-red-600" : "bg-green-50 text-green-700"}`}>
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-navy">{titulo}</div>
          <div className="text-[11px] text-acero">{descripcion}</div>
        </div>
        <Pill tone={items.length ? "danger" : "success"}>{items.length}</Pill>
      </div>
      {items.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-navy/5 pt-2">
          {items.slice(0, 4).map((t) => (
            <li key={t.id} className="truncate text-xs">
              <Link href={`/admin/viajes/${t.id}`} className="font-medium text-navy-light hover:underline">
                {t.cliente}
              </Link>
              <span className="text-acero"> · {t.ruta}</span>
            </li>
          ))}
          {items.length > 4 && <li className="text-[11px] text-acero">y {items.length - 4} más…</li>}
        </ul>
      )}
    </div>
  );
}

export default async function PanelControl() {
  await requireSession();
  const [stats, vtos, rent, tarjetas, mant] = await Promise.all([
    getStats(),
    resumenVencimientos().catch(() => null),
    calcularRentabilidad("mes"),
    tarjetasTablero(false),
    alertasMantenimiento().catch(() => []),
  ]);

  const alertas = resumenAlertas(tarjetas);
  const totalAlertas = alertas.gps.length + alertas.sinFacturar.length + alertas.sinCobrar.length;
  const porEstado = ACTIVOS.map((e) => ({ estado: e, n: tarjetas.filter((t) => t.estado === e).length }));
  const totalActivos = porEstado.reduce((s, x) => s + x.n, 0);

  // desdeMes = día 1 a las 03:00 UTC (medianoche argentina): el mes/año UTC es el del mes en curso.
  const mesLabel = `${MESES_LARGO[stats.desdeMes.getUTCMonth()]} ${stats.desdeMes.getUTCFullYear()}`;
  const margenPct = rent.totales.ingreso > 0 ? Math.round((rent.totales.margen / rent.totales.ingreso) * 100) : null;

  // Documentos con problemas (vencidos, faltantes, por vencer), los más urgentes primero.
  const vtoItems = vtos
    ? [...vtos.choferes, ...vtos.vehiculos]
        .flatMap((g) =>
          g.items
            .filter((i) => i.estado === "vencido" || i.estado === "por_vencer" || i.estado === "falta")
            .map((i) => ({ ...i, entidad: g.nombre, grupoId: g.id }))
        )
        .sort((a, b) => {
          const o: Record<string, number> = { vencido: 0, falta: 1, por_vencer: 2 };
          return o[a.estado] - o[b.estado] || (a.dias ?? 1e9) - (b.dias ?? 1e9);
        })
    : [];

  return (
    <PageContainer>
      <PageHeader
        title="Inicio"
        description={<>Resumen operativo de <span className="font-medium text-navy-light">{mesLabel}</span></>}
        actions={
          <>
            <ActionLink href="/admin/eirs/nuevo" variant="secondary">
              <PackageCheck aria-hidden /> Cargar EIR
            </ActionLink>
            <ActionLink href="/admin/pesadas/nuevo" variant="secondary">
              <Scale aria-hidden /> Cargar pesada
            </ActionLink>
            <ActionLink href="/admin/viajes/nuevo" variant="primary">
              <Plus aria-hidden /> Nuevo viaje
            </ActionLink>
          </>
        }
      />

      {stats.presupuestos > 0 && (
        <Link
          href="/admin/viajes"
          className="mb-4 flex items-center gap-3 rounded-xl border border-oro/50 bg-oro/10 px-4 py-3 transition-colors hover:bg-oro/15"
        >
          <ClipboardList className="size-5 shrink-0 text-[#9C7F2E]" aria-hidden />
          <span className="flex-1 text-sm font-semibold text-navy">
            {stats.presupuestos} presupuesto{stats.presupuestos !== 1 ? "s" : ""} sin confirmar
          </span>
          <span className="flex items-center gap-1 text-xs font-semibold text-navy-light">
            Ver viajes <ArrowRight className="size-3.5" aria-hidden />
          </span>
        </Link>
      )}

      {/* KPIs del mes */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          tone="dark"
          label="Viajes del mes"
          value={stats.viajesMes}
          hint={`${rent.totales.viajes} facturado${rent.totales.viajes !== 1 ? "s" : ""} o cobrado${rent.totales.viajes !== 1 ? "s" : ""}`}
          icon={Route}
          href="/admin/viajes"
        />
        <StatCard
          label="Facturado neto"
          value={pesos(rent.totales.ingreso)}
          hint="Sin IVA · viajes facturados/cobrados"
          icon={Receipt}
          href="/admin/operaciones?tab=rentabilidad&periodo=mes"
        />
        <StatCard
          label="Gastos"
          value={pesos(rent.totales.gastos)}
          hint="Cargados este mes"
          icon={Wallet}
          href="/admin/gastos"
        />
        <StatCard
          label="Margen"
          value={pesos(rent.totales.margen)}
          hint={margenPct != null ? `${margenPct}% sobre lo facturado` : "Sin facturación este mes"}
          icon={TrendingUp}
          tone={rent.totales.margen < 0 ? "negative" : "default"}
          href="/admin/operaciones?tab=rentabilidad&periodo=mes"
        />
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-5">
        {/* Viajes activos por estado */}
        <Panel className="lg:col-span-2">
          <PanelHeader
            title="Viajes activos"
            description={`${totalActivos} en operación`}
            action={
              <Link href="/admin/operaciones" className="flex items-center gap-1 text-xs font-medium text-navy-light hover:underline">
                Tablero <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            }
          />
          {totalActivos === 0 ? (
            <EmptyState compact icon={Route} title="No hay viajes en curso" description="Los viajes pendientes, en curso o por cobrar aparecen acá." />
          ) : (
            <ul className="space-y-2">
              {porEstado.map(({ estado, n }) => (
                <li key={estado} className="flex items-center gap-3">
                  <Pill className={`w-28 justify-center ${ESTADO_VIAJE_COLORS[estado] ?? ""}`}>{ESTADO_VIAJE_LABELS[estado] ?? estado}</Pill>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-navy/5">
                    <div
                      className="h-full rounded-full bg-oro"
                      style={{ width: `${totalActivos ? Math.max(n ? 4 : 0, (n / totalActivos) * 100) : 0}%` }}
                    />
                  </div>
                  <span className="w-6 text-right text-sm font-semibold tabular-nums text-navy">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* Alertas de operaciones */}
        <Panel className="lg:col-span-3">
          <PanelHeader
            title="Alertas de operaciones"
            description={totalAlertas ? `${totalAlertas} viaje${totalAlertas !== 1 ? "s" : ""} para revisar` : "Todo en orden"}
            action={
              <Link href="/admin/operaciones" className="flex items-center gap-1 text-xs font-medium text-navy-light hover:underline">
                Operaciones <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            }
          />
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <AlertaGrupo titulo="Sin GPS" descripcion="En curso sin ubicación (2 h)" icon={MapPinOff} items={alertas.gps} />
            <AlertaGrupo titulo="Sin facturar" descripcion="EIR recibido hace +3 días" icon={Receipt} items={alertas.sinFacturar} />
            <AlertaGrupo titulo="Sin cobrar" descripcion="Facturado hace +30 días" icon={Banknote} items={alertas.sinCobrar} />
          </div>
        </Panel>
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-5">
        {/* Vencimientos */}
        <Panel className="lg:col-span-3">
          <PanelHeader
            title="Vencimientos de documentación"
            description={
              vtos
                ? `${vtos.vencidos} vencido${vtos.vencidos !== 1 ? "s" : ""} · ${vtos.porVencer} por vencer · ${vtos.faltan} sin cargar`
                : "No se pudo calcular"
            }
            action={
              <Link href="/admin/vencimientos" className="flex items-center gap-1 text-xs font-medium text-navy-light hover:underline">
                Ver todos <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            }
          />
          {vtoItems.length === 0 ? (
            <EmptyState compact icon={AlarmClock} title="Documentación al día" description="No hay documentos vencidos, por vencer ni faltantes." />
          ) : (
            <ul className="divide-y divide-navy/5">
              {vtoItems.slice(0, 6).map((i, idx) => (
                <li key={`${i.grupoId}-${i.tipo}-${idx}`} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-navy">{i.entidad}</div>
                    <div className="truncate text-xs text-acero">
                      {labelTipo(i.tipo)}
                      {i.dias != null && ` · ${textoDias(i.dias)}`}
                    </div>
                  </div>
                  <Pill tone={i.estado === "vencido" ? "danger" : i.estado === "falta" ? "neutral" : "warning"}>
                    {i.estado === "falta" ? "Falta cargar" : ESTADO_VTO_LABEL[i.estado as keyof typeof ESTADO_VTO_LABEL]}
                  </Pill>
                </li>
              ))}
              {vtoItems.length > 6 && (
                <li className="pt-2 text-xs text-acero">
                  y {vtoItems.length - 6} más — <Link href="/admin/vencimientos" className="text-navy-light hover:underline">ver vencimientos</Link>
                </li>
              )}
            </ul>
          )}
          {mant.length > 0 && (
            <div className="mt-3 border-t border-navy/5 pt-3">
              <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-acero">
                <span>Mantenimiento de flota</span>
                <Link href="/admin/mantenimiento" className="font-medium normal-case tracking-normal text-navy-light hover:underline">
                  Ver
                </Link>
              </div>
              <ul className="divide-y divide-navy/5">
                {mant.slice(0, 4).map((m) => (
                  <li key={m.mantenimientoId} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-navy">{m.patente}</div>
                      <div className="truncate text-xs text-acero">
                        {m.tipoLabel}
                        {m.dias != null && ` · ${m.dias < 0 ? `vencido hace ${-m.dias} d` : `en ${m.dias} d`}`}
                        {m.kmRestantes != null && ` · ${m.kmRestantes < 0 ? `pasado ${-m.kmRestantes} km` : `faltan ${m.kmRestantes} km`}`}
                      </div>
                    </div>
                    <Pill tone={m.estado === "vencido" ? "danger" : "warning"}>
                      {m.estado === "vencido" ? "Vencido" : "Próximo"}
                    </Pill>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>

        {/* Accesos rápidos */}
        <Panel className="lg:col-span-2">
          <PanelHeader title="Accesos rápidos" />
          <div className="grid grid-cols-2 gap-2">
            {[
              { href: "/admin/eirs/nuevo", label: "Cargar EIR", icon: PackageCheck },
              { href: "/admin/pesadas/nuevo", label: "Cargar pesada", icon: Scale },
              { href: "/admin/viajes/nuevo", label: "Nuevo viaje", icon: Route },
              { href: "/admin/gastos", label: "Registrar gasto", icon: Wallet },
            ].map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="flex flex-col items-start gap-2 rounded-lg border border-navy/8 p-3 text-sm font-semibold text-navy transition-colors hover:border-oro/60 hover:bg-oro/5"
              >
                <span className="flex size-8 items-center justify-center rounded-md bg-navy text-oro">
                  <Icon className="size-4" aria-hidden />
                </span>
                {label}
              </Link>
            ))}
          </div>
        </Panel>
      </div>

      {/* Gráfico de facturación — colapsado por defecto */}
      <details className="group rounded-xl border border-navy/8 bg-white">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 select-none">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-navy">Facturación por mes</span>
            <span className="text-xs text-acero">— facturas emitidas, desde el inicio</span>
          </div>
          <span className="inline-block text-xs text-acero transition-transform duration-200 group-open:rotate-180">▼</span>
        </summary>
        <div className="border-t border-navy/5 px-5 pb-5">
          <div className="pt-4">
            <FacturacionChart data={stats.chartData} />
          </div>
          <div className="mt-3 text-right">
            <Link href="/admin/facturas" className="text-xs text-navy-light hover:underline">
              Ver todas las facturas →
            </Link>
          </div>
        </div>
      </details>
    </PageContainer>
  );
}
