"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Truck, User } from "lucide-react";
import { textoDias } from "@/lib/vencimientos";
import { Field, Select } from "@/components/ui/form";

type VehiculoOpt = { id: string; patente: string; marca: string; modelo: string };
type EmpleadoOpt = { id: string; nombre: string; apellido: string | null; activo: boolean };
type Problema = { entidad: "chofer" | "vehiculo"; nombre: string; label: string; estado: "vencido" | "por_vencer"; dias: number | null };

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
      <Field label="Vehículo">
        <Select name="vehiculoId" value={vehiculoId} onChange={(ev) => cambiar(ev.target.value, empleadoId)}>
          <option value="">— Sin asignar —</option>
          {vehiculos.map((v) => (
            <option key={v.id} value={v.id}>{v.patente} · {v.marca} {v.modelo}</option>
          ))}
          {vehiculos.length === 0 && <option value="" disabled>No hay vehículos cargados</option>}
        </Select>
      </Field>

      <Field label="Chofer">
        <Select name="empleadoId" value={empleadoId} onChange={(ev) => cambiar(vehiculoId, ev.target.value)}>
          <option value="">— Sin asignar —</option>
          {opcionesEmpleados.map((e) => (
            <option key={e.id} value={e.id}>{e.apellido ? `${e.apellido}, ` : ""}{e.nombre}</option>
          ))}
          {empleadoId && !opcionesEmpleados.some((e) => e.id === empleadoId) && <option value={empleadoId}>(chofer actual)</option>}
        </Select>
      </Field>

      {problemas.length > 0 && (
        <div
          role="status"
          className={`sm:col-span-2 rounded-lg border px-4 py-3 text-xs ${
            hayVencidos ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          <p className="mb-1.5 flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {hayVencidos ? "Documentación vencida" : "Documentación por vencer"} — podés asignarlo igual.
          </p>
          <ul className="space-y-1">
            {problemas.map((p, i) => (
              <li key={i} className="flex items-center gap-1.5">
                {p.entidad === "vehiculo" ? <Truck className="size-3.5 shrink-0" aria-hidden /> : <User className="size-3.5 shrink-0" aria-hidden />}
                <span>{p.nombre}: {p.label} — {textoDias(p.dias)}</span>
              </li>
            ))}
          </ul>
          <Link href="/admin/vencimientos" className="mt-2 inline-block font-medium underline underline-offset-2">Ver vencimientos →</Link>
        </div>
      )}
    </>
  );
}
