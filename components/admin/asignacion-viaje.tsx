"use client";

import { useEffect, useState } from "react";
import { textoDias } from "@/lib/vencimientos";

type VehiculoOpt = { id: string; patente: string; marca: string; modelo: string };
type EmpleadoOpt = { id: string; nombre: string; apellido: string | null; activo: boolean };
type Problema = { entidad: "chofer" | "vehiculo"; nombre: string; label: string; estado: "vencido" | "por_vencer"; dias: number | null };

const selectCls =
  "border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-[#C9A84C] transition-colors text-[#0F1A2E]";
const labelCls = "text-[#4A5568] text-xs font-medium uppercase tracking-wider";

async function consultar(vehiculoId: string, empleadoId: string): Promise<Problema[]> {
  if (!vehiculoId && !empleadoId) return [];
  const qs = new URLSearchParams();
  if (vehiculoId) qs.set("vehiculoId", vehiculoId);
  if (empleadoId) qs.set("empleadoId", empleadoId);
  const res = await fetch(`/api/vencimientos/asignacion?${qs}`).catch(() => null);
  if (!res?.ok) return [];
  return ((await res.json()) as { problemas: Problema[] }).problemas ?? [];
}

/** Selectores de vehículo y chofer con aviso de documentación vencida (aviso, no bloqueo). */
export default function AsignacionViaje({
  vehiculos,
  vehiculoIdInicial,
  empleadoIdInicial,
}: {
  vehiculos: VehiculoOpt[];
  vehiculoIdInicial: string | null;
  empleadoIdInicial: string | null;
}) {
  const [vehiculoId, setVehiculoId] = useState(vehiculoIdInicial ?? "");
  const [empleadoId, setEmpleadoId] = useState(empleadoIdInicial ?? "");
  const [empleados, setEmpleados] = useState<EmpleadoOpt[]>([]);
  const [problemas, setProblemas] = useState<Problema[]>([]);

  useEffect(() => {
    let vivo = true;
    fetch("/api/empleados")
      .then((r) => (r.ok ? r.json() : []))
      .then((list: EmpleadoOpt[]) => vivo && setEmpleados(list))
      .catch(() => {});
    consultar(vehiculoIdInicial ?? "", empleadoIdInicial ?? "").then((p) => vivo && setProblemas(p));
    return () => {
      vivo = false;
    };
  }, [vehiculoIdInicial, empleadoIdInicial]);

  function cambiar(v: string, e: string) {
    setVehiculoId(v);
    setEmpleadoId(e);
    consultar(v, e).then(setProblemas);
  }

  const opcionesEmpleados = empleados.filter((e) => e.activo || e.id === empleadoId);
  const hayVencidos = problemas.some((p) => p.estado === "vencido");

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>Vehículo</label>
        <select name="vehiculoId" value={vehiculoId} onChange={(ev) => cambiar(ev.target.value, empleadoId)} className={selectCls}>
          <option value="">— Sin asignar —</option>
          {vehiculos.map((v) => (
            <option key={v.id} value={v.id}>{v.patente} · {v.marca} {v.modelo}</option>
          ))}
          {vehiculos.length === 0 && <option value="" disabled>No hay vehículos cargados</option>}
        </select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>Chofer</label>
        <select name="empleadoId" value={empleadoId} onChange={(ev) => cambiar(vehiculoId, ev.target.value)} className={selectCls}>
          <option value="">— Sin asignar —</option>
          {opcionesEmpleados.map((e) => (
            <option key={e.id} value={e.id}>{e.apellido ? `${e.apellido}, ` : ""}{e.nombre}</option>
          ))}
          {empleadoId && !opcionesEmpleados.some((e) => e.id === empleadoId) && <option value={empleadoId}>(chofer actual)</option>}
        </select>
      </div>

      {problemas.length > 0 && (
        <div
          className={`sm:col-span-2 rounded-lg px-4 py-3 text-xs ${
            hayVencidos ? "bg-red-50 text-red-700 border border-red-100" : "bg-yellow-50 text-yellow-800 border border-yellow-100"
          }`}
        >
          <p className="font-semibold mb-1">
            {hayVencidos ? "⚠️ Documentación vencida" : "Documentación por vencer"} — podés asignarlo igual.
          </p>
          <ul className="space-y-0.5">
            {problemas.map((p, i) => (
              <li key={i}>
                {p.entidad === "vehiculo" ? "🚛" : "👷"} {p.nombre}: {p.label} — {textoDias(p.dias)}
              </li>
            ))}
          </ul>
          <a href="/admin/vencimientos" className="underline mt-1 inline-block">Ver vencimientos →</a>
        </div>
      )}
    </>
  );
}
