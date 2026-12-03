"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TIPOS_DOCUMENTO } from "@/lib/vencimientos";

type Opt = { id: string; label: string };

const inputCls =
  "border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-[#C9A84C] transition-colors text-[#0F1A2E] placeholder:text-gray-400";
const labelCls = "text-[#4A5568] text-xs font-medium uppercase tracking-wider";

export default function DocumentoForm({
  empleados,
  vehiculos,
  inicial,
}: {
  empleados: Opt[];
  vehiculos: Opt[];
  inicial: { tipo?: string; empleadoId?: string; vehiculoId?: string };
}) {
  const router = useRouter();
  const [tipo, setTipo] = useState(inicial.tipo && TIPOS_DOCUMENTO[inicial.tipo] ? inicial.tipo : "vtv");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const def = TIPOS_DOCUMENTO[tipo];
  const muestraChofer = def?.aplica === "chofer" || def?.aplica === "ambos" || !!inicial.empleadoId;
  const muestraVehiculo = def?.aplica === "vehiculo" || def?.aplica === "ambos" || !!inicial.vehiculoId;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    const body = Object.fromEntries(new FormData(e.currentTarget).entries());
    try {
      const res = await fetch("/api/documentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Error al guardar");
      router.push(inicial.empleadoId || inicial.vehiculoId ? "/admin/vencimientos" : "/admin/documentos");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="bg-white rounded-xl border border-gray-100 p-6 max-w-2xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Tipo *</label>
          <select name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className={inputCls}>
            {Object.entries(TIPOS_DOCUMENTO).map(([k, t]) => (
              <option key={k} value={k}>{t.label}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Nombre *</label>
          <input name="nombre" required defaultValue={def?.label ?? ""} key={tipo} className={inputCls} />
        </div>

        {muestraChofer && (
          <div className="flex flex-col gap-1.5">
            <label className={labelCls}>Chofer</label>
            <select name="empleadoId" defaultValue={inicial.empleadoId ?? ""} className={inputCls}>
              <option value="">— Ninguno —</option>
              {empleados.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </div>
        )}
        {muestraVehiculo && (
          <div className="flex flex-col gap-1.5">
            <label className={labelCls}>Vehículo</label>
            <select name="vehiculoId" defaultValue={inicial.vehiculoId ?? ""} className={inputCls}>
              <option value="">— Ninguno —</option>
              {vehiculos.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Fecha de emisión</label>
          <input name="fecha" placeholder="DD/MM/AAAA" maxLength={10} className={inputCls} />
        </div>
        {def?.alertaDias !== null && (
          <div className="flex flex-col gap-1.5">
            <label className={labelCls}>Vencimiento *</label>
            <input name="vencimiento" required placeholder="DD/MM/AAAA" maxLength={10} pattern="\d{1,2}/\d{1,2}/\d{4}" className={inputCls} />
            <p className="text-[11px] text-[#4A5568]">Avisa {def?.alertaDias} días antes.</p>
          </div>
        )}
        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <label className={labelCls}>Link al archivo (Drive, PDF…)</label>
          <input name="url" type="url" placeholder="https://…" className={inputCls} />
        </div>
        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <label className={labelCls}>Notas</label>
          <textarea name="notas" rows={2} className={`${inputCls} resize-none`} />
        </div>
      </div>

      {error && <p className="mt-4 text-red-500 text-xs">{error}</p>}
      <div className="mt-6 flex gap-3">
        <button
          type="submit"
          disabled={guardando}
          className="bg-[#C9A84C] text-[#0F1A2E] font-bold px-6 py-2.5 rounded text-sm hover:bg-[#E8C96A] transition-colors disabled:opacity-60"
        >
          {guardando ? "Guardando..." : "Guardar documento"}
        </button>
        <button type="button" onClick={() => router.back()} className="border border-gray-200 text-[#4A5568] px-5 py-2.5 rounded text-sm hover:bg-gray-50">
          Cancelar
        </button>
      </div>
    </form>
  );
}
