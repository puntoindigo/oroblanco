"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ESTADO_VIAJE_LABELS } from "@/lib/constants";
import { fechaAR } from "@/lib/imagen-cliente";
import type { FilaGrupo, FilaViaje, Periodo, Rentabilidad } from "@/lib/rentabilidad";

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
    <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
      <p className="px-5 pt-4 pb-2 text-xs font-semibold text-[#4A5568] uppercase tracking-wider">{titulo}</p>
      {filas.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-gray-400">Sin datos en el período.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-gray-100 bg-gray-50">
                {columnas.map((c) => (
                  <th
                    key={c.key}
                    onClick={() => setOrden((o) => ({ key: c.key, desc: o.key === c.key ? !o.desc : true }))}
                    className={`px-4 py-2 text-xs font-medium text-[#4A5568] uppercase tracking-wider cursor-pointer select-none whitespace-nowrap ${
                      c.num ? "text-right" : "text-left"
                    }`}
                  >
                    {c.label}
                    {orden.key === c.key && (orden.desc ? " ↓" : " ↑")}
                  </th>
                ))}
                <th className="px-4 py-2 text-xs font-medium text-[#4A5568] uppercase tracking-wider text-right">Margen %</th>
              </tr>
            </thead>
            <tbody>
              {ordenadas.map((f) => (
                <tr key={claveFila(f)} className="border-b border-gray-50 hover:bg-gray-50/50">
                  {columnas.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-2 ${c.num ? "text-right tabular-nums" : ""} ${
                        c.key === "margen" ? (f.margen < 0 ? "text-red-600 font-semibold" : "text-green-700 font-semibold") : "text-[#0F1A2E]"
                      }`}
                    >
                      {c.render ? c.render(f) : c.num ? pesos(Number(f[c.key])) : String(f[c.key] ?? "—")}
                    </td>
                  ))}
                  <td className="px-4 py-2 text-right tabular-nums text-[#4A5568]">{pct(f.margen, f.ingreso)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-gray-50 font-semibold text-[#0F1A2E]">
                {columnas.map((c, i) => (
                  <td key={c.key} className={`px-4 py-2 ${c.num ? "text-right tabular-nums" : ""}`}>
                    {i === 0 ? "Total" : c.key === "ingreso" ? pesos(tot.ingreso) : c.key === "gastos" ? pesos(tot.gastos) : c.key === "margen" ? pesos(tot.margen) : ""}
                  </td>
                ))}
                <td className="px-4 py-2 text-right tabular-nums">{pct(tot.margen, tot.ingreso)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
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
      <div className="flex flex-wrap gap-2">
        {PERIODOS.map((p) => (
          <Link
            key={p.value}
            href={`/admin/operaciones?tab=rentabilidad&periodo=${p.value}`}
            className={`text-xs px-3 py-2 rounded border transition-colors ${
              p.value === periodo ? "bg-[#0F1A2E] text-white border-[#0F1A2E]" : "bg-white text-[#4A5568] border-gray-200 hover:bg-gray-50"
            }`}
          >
            {p.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { l: "Ingreso neto (sin IVA)", v: pesos(t.ingreso) },
          { l: "Gastos", v: pesos(t.gastos) },
          { l: "Margen", v: pesos(t.margen), c: t.margen < 0 ? "text-red-600" : "text-green-700" },
          { l: "Viajes facturados", v: String(t.viajes) },
        ].map((k) => (
          <div key={k.l} className="bg-white rounded-xl border border-gray-100 p-4">
            <p className="text-xs text-[#4A5568] uppercase tracking-wider">{k.l}</p>
            <p className={`text-xl font-bold mt-1 ${k.c ?? "text-[#0F1A2E]"}`}>{k.v}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-[#4A5568] -mt-3">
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
              <Link href={`/admin/viajes/${f.id}`} className="hover:underline">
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
