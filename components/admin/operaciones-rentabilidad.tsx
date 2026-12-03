"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ESTADO_VIAJE_LABELS } from "@/lib/constants";
import { fechaAR } from "@/lib/imagen-cliente";
import type { FilaGrupo, FilaViaje, Periodo, Rentabilidad } from "@/lib/rentabilidad";
import { ArrowDown, ArrowUp, Receipt, TrendingUp, Truck, Wallet } from "lucide-react";
import { PanelHeader } from "@/components/ui/panel";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { TableShell, tableCls, tbodyCls, thCls, theadRowCls } from "@/components/ui/table-shell";
import { cn } from "@/lib/utils";

const PERIODOS: { value: Periodo; label: string }[] = [
  { value: "mes", label: "Este mes" },
  { value: "3m", label: "Últimos 3 meses" },
  { value: "anio", label: "Último año" },
];

const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-AR")}`;
const pct = (margen: number, ingreso: number) => (ingreso > 0 ? `${Math.round((100 * margen) / ingreso)}%` : "—");

type Col<T> = { key: keyof T & string; label: string; num?: boolean; render?: (f: T) => React.ReactNode };

function TablaOrdenable<T extends { ingreso: number; gastos: number; margen: number }>({
  titulo,
  filas,
  columnas,
  claveFila,
  ordenInicial,
}: {
  titulo: string;
  filas: T[];
  columnas: Col<T>[];
  claveFila: (f: T) => string;
  ordenInicial: keyof T & string;
}) {
  const [orden, setOrden] = useState<{ key: keyof T & string; desc: boolean }>({ key: ordenInicial, desc: true });
  const ordenadas = useMemo(() => {
    const k = orden.key;
    return [...filas].sort((a, b) => {
      const va = a[k];
      const vb = b[k];
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va ?? "").localeCompare(String(vb ?? ""));
      return orden.desc ? -cmp : cmp;
    });
  }, [filas, orden]);

  const tot = filas.reduce(
    (s, f) => ({ ingreso: s.ingreso + f.ingreso, gastos: s.gastos + f.gastos, margen: s.margen + f.margen }),
    { ingreso: 0, gastos: 0, margen: 0 }
  );

  return (
    <section>
      <PanelHeader title={titulo} />
      {filas.length === 0 ? (
        <EmptyState title="Sin datos en el período." />
      ) : (
        <TableShell>
          <table className={tableCls}>
            <thead>
              <tr className={theadRowCls}>
                {columnas.map((c) => (
                  <th
                    key={c.key}
                    onClick={() => setOrden((o) => ({ key: c.key, desc: o.key === c.key ? !o.desc : true }))}
                    aria-sort={orden.key === c.key ? (orden.desc ? "descending" : "ascending") : undefined}
                    className={cn(thCls, "cursor-pointer select-none hover:text-navy", c.num ? "text-right" : "text-left")}
                  >
                    <span className={cn("inline-flex items-center gap-1", orden.key === c.key && "text-navy")}>
                      {c.label}
                      {orden.key === c.key && (orden.desc ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />)}
                    </span>
                  </th>
                ))}
                <th className={cn(thCls, "text-right")}>Margen %</th>
              </tr>
            </thead>
            <tbody className={tbodyCls}>
              {ordenadas.map((f) => (
                <tr key={claveFila(f)} className="transition-colors hover:bg-blanco">
                  {columnas.map((c) => (
                    <td
                      key={c.key}
                      className={cn(
                        "px-4 py-2.5 whitespace-nowrap",
                        c.num && "text-right tabular-nums",
                        c.key === "margen" ? (f.margen < 0 ? "font-semibold text-red-600" : "font-semibold text-green-700") : "text-navy"
                      )}
                    >
                      {c.render ? c.render(f) : c.num ? pesos(Number(f[c.key])) : String(f[c.key] ?? "—")}
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right tabular-nums text-acero">{pct(f.margen, f.ingreso)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-navy/8 bg-blanco font-semibold text-navy">
                {columnas.map((c, i) => (
                  <td key={c.key} className={cn("px-4 py-2.5 whitespace-nowrap", c.num && "text-right tabular-nums")}>
                    {i === 0 ? "Total" : c.key === "ingreso" ? pesos(tot.ingreso) : c.key === "gastos" ? pesos(tot.gastos) : c.key === "margen" ? pesos(tot.margen) : ""}
                  </td>
                ))}
                <td className="px-4 py-2.5 text-right tabular-nums">{pct(tot.margen, tot.ingreso)}</td>
              </tr>
            </tfoot>
          </table>
        </TableShell>
      )}
    </section>
  );
}

export default function OperacionesRentabilidad({ datos, periodo }: { datos: Rentabilidad; periodo: Periodo }) {
  const t = datos.totales;
  const colsGrupo = (label: string): Col<FilaGrupo>[] => [
    { key: "label", label },
    { key: "viajes", label: "Viajes", num: true, render: (f) => f.viajes },
    { key: "ingreso", label: "Ingreso neto", num: true },
    { key: "gastos", label: "Gastos", num: true },
    { key: "margen", label: "Margen", num: true },
  ];

  return (
    <div className="space-y-6">
      <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-lg border border-navy/10 bg-white p-1">
        {PERIODOS.map((p) => (
          <Link
            key={p.value}
            href={`/admin/operaciones?tab=rentabilidad&periodo=${p.value}`}
            aria-current={p.value === periodo ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
              p.value === periodo ? "bg-navy text-oro" : "text-acero hover:bg-blanco hover:text-navy"
            )}
          >
            {p.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Ingreso neto (sin IVA)" value={pesos(t.ingreso)} icon={Receipt} />
        <StatCard label="Gastos" value={pesos(t.gastos)} icon={Wallet} />
        <StatCard label="Margen" value={pesos(t.margen)} icon={TrendingUp} tone={t.margen < 0 ? "negative" : "positive"} />
        <StatCard label="Viajes facturados" value={String(t.viajes)} icon={Truck} />
      </div>
      <p className="-mt-3 text-xs text-acero">
        Ingresos: viajes facturados o cobrados con fecha desde el {fechaAR(datos.desde, false)}; si el precio incluye IVA se
        descuenta el 21%. Gastos: todos los cargados en el período (los que no están imputados a un viaje o vehículo solo
        suman en el total y por mes).
      </p>

      <TablaOrdenable<FilaGrupo> titulo="Por mes" filas={datos.porMes} columnas={colsGrupo("Mes")} claveFila={(f) => f.clave} ordenInicial="label" />
      <TablaOrdenable<FilaGrupo> titulo="Por vehículo" filas={datos.porVehiculo} columnas={colsGrupo("Vehículo")} claveFila={(f) => f.clave} ordenInicial="margen" />
      <TablaOrdenable<FilaGrupo> titulo="Por cliente" filas={datos.porCliente} columnas={colsGrupo("Cliente")} claveFila={(f) => f.clave} ordenInicial="ingreso" />
      <TablaOrdenable<FilaViaje>
        titulo="Por viaje"
        filas={datos.porViaje}
        claveFila={(f) => f.id}
        ordenInicial="margen"
        columnas={[
          { key: "fecha", label: "Fecha", render: (f) => (f.fecha ? fechaAR(f.fecha, false) : "—") },
          {
            key: "cliente",
            label: "Cliente",
            render: (f) => (
              <Link href={`/admin/viajes/${f.id}`} className="font-medium text-navy-light hover:underline">
                {f.cliente}
              </Link>
            ),
          },
          { key: "ruta", label: "Ruta" },
          { key: "vehiculo", label: "Vehículo" },
          { key: "estado", label: "Estado", render: (f) => ESTADO_VIAJE_LABELS[f.estado] ?? f.estado },
          { key: "ingreso", label: "Ingreso neto", num: true },
          { key: "gastos", label: "Gastos", num: true },
          { key: "margen", label: "Margen", num: true },
        ]}
      />
    </div>
  );
}
