"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MOVIMIENTO_EIR_LABELS, TIPOS_CONTENEDOR, ARMADORES } from "@/lib/constants";
import { achicarFoto, isoALocalAR } from "@/lib/imagen-cliente";
import EirLote from "@/components/admin/eir-lote";

export type ViajeOpt = { id: string; label: string };

export type EirValores = {
  id?: string;
  numeroEIR?: string | null;
  fecha?: string | null;
  movimiento?: string | null;
  contenedorNum?: string | null;
  tipoContenedor?: string | null;
  tara?: number | null;
  mgw?: number | null;
  armador?: string | null;
  buque?: string | null;
  voyageNum?: string | null;
  booking?: string | null;
  destino?: string | null;
  mercaderia?: string | null;
  precintos?: string | null;
  observaciones?: string | null;
  camionPatente?: string | null;
  choferNombre?: string | null;
  viajeId?: string | null;
  vehiculoId?: string | null;
  empleadoId?: string | null;
};

export type Opcion = { id: string; label: string };

const input =
  "border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-[#C9A84C] transition-colors text-[#0F1A2E] placeholder:text-gray-400 w-full";
const labelCls = "text-[#4A5568] text-xs font-medium uppercase tracking-wider";

/** Paso 1 (alta): subir foto → OCR → formulario precargado. */
export default function EirUpload({ viajes, viajeIdInicial }: { viajes: ViajeOpt[]; viajeIdInicial?: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [valores, setValores] = useState<EirValores | null>(null);
  const [extra, setExtra] = useState<{ archivoUrl: string | null; ocrRaw: unknown } | null>(null);
  const [aviso, setAviso] = useState("");
  const [lote, setLote] = useState<File[] | null>(null);

  function onArchivos(list: FileList | null) {
    const files = list ? [...list] : [];
    if (files.length === 0) return;
    if (files.length === 1) return void onFoto(files[0]);
    setValores(null);
    setLote(files);
  }

  if (lote) {
    return (
      <div className="max-w-4xl">
        <EirLote files={lote} viajeId={viajeIdInicial} onCerrar={() => setLote(null)} />
      </div>
    );
  }

  async function onFoto(file: File | undefined) {
    if (!file) return;
    setError("");
    setAviso("");
    setProcesando(true);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(file));
    try {
      const blob = await achicarFoto(file);
      const fd = new FormData();
      fd.append("foto", blob, "eir.jpg");
      const res = await fetch("/api/eir/ocr", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Error");
      setValores({ ...(data.campos ?? {}), viajeId: viajeIdInicial ?? null });
      setExtra({ archivoUrl: data.archivoUrl, ocrRaw: data.ocrRaw });
      if (!data.ocrOk) setAviso("No se pudieron leer los datos automáticamente: completalos a mano.");
      else if (!data.archivoUrl) setAviso("Los datos se leyeron, pero la foto no se guardó (Blob no disponible).");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al procesar la foto");
    } finally {
      setProcesando(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white rounded-xl border border-gray-100 p-6">
        <label className={labelCls}>Foto del EIR</label>
        <p className="text-xs text-[#4A5568] mt-1">
          Una foto: revisás los datos antes de guardar. Varias: se guardan todas como “sin revisar” y se
          vinculan solas al viaje con el mismo contenedor.
        </p>
        <div className="mt-2 flex flex-col sm:flex-row gap-4 items-start">
          <div className="flex flex-wrap gap-2">
            <label className="cursor-pointer bg-[#C9A84C] text-[#0F1A2E] font-bold px-5 py-2.5 rounded text-sm hover:bg-[#E8C96A] transition-colors">
              {procesando ? "Leyendo EIR…" : preview ? "📷 Otra foto" : "📷 Sacar foto"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                disabled={procesando}
                onChange={(e) => onArchivos(e.target.files)}
              />
            </label>
            <label className="cursor-pointer border border-[#C9A84C] text-[#0F1A2E] font-semibold px-5 py-2.5 rounded text-sm hover:bg-[#C9A84C]/10 transition-colors">
              🗂️ Subir varias fotos
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                disabled={procesando}
                onChange={(e) => onArchivos(e.target.files)}
              />
            </label>
          </div>
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="EIR" className="max-h-64 rounded border border-gray-100" />
          )}
        </div>
        {error && <p className="mt-3 text-red-500 text-xs">{error}</p>}
        {aviso && <p className="mt-3 text-amber-700 text-xs">{aviso}</p>}
      </div>

      {valores && (
        <EirForm valores={valores} viajes={viajes} archivoUrl={extra?.archivoUrl ?? null} ocrRaw={extra?.ocrRaw} />
      )}
    </div>
  );
}

/** Formulario de EIR: alta (POST /api/eir) o edición/revisión (PUT /api/eir/[id]). */
export function EirForm({
  valores,
  viajes,
  archivoUrl,
  ocrRaw,
  vehiculos,
  empleados,
}: {
  valores: EirValores;
  viajes: ViajeOpt[];
  archivoUrl?: string | null;
  ocrRaw?: unknown;
  /** Si se pasan, se muestran selectores para corregir el vínculo (vacío = automático por patente/nombre). */
  vehiculos?: Opcion[];
  empleados?: Opcion[];
}) {
  const router = useRouter();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const esEdicion = !!valores.id;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    const body: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget).entries());
    if (!body.viajeId) body.viajeId = null;
    if ("vehiculoId" in body && !body.vehiculoId) body.vehiculoId = null;
    if ("empleadoId" in body && !body.empleadoId) body.empleadoId = null;
    if (!esEdicion) {
      body.archivoUrl = archivoUrl ?? null;
      body.ocrRaw = ocrRaw ?? null;
    }
    try {
      const res = await fetch(esEdicion ? `/api/eir/${valores.id}` : "/api/eir", {
        method: esEdicion ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Error al guardar");
      router.push("/admin/eirs");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
      setGuardando(false);
    }
  }

  async function onDelete() {
    if (!valores.id || !confirm("¿Borrar este EIR?")) return;
    await fetch(`/api/eir/${valores.id}`, { method: "DELETE" });
    router.push("/admin/eirs");
    router.refresh();
  }

  const v = valores;
  const campo = (name: keyof EirValores, label: string, extraProps: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="flex flex-col gap-1.5">
      <label className={labelCls}>{label}</label>
      <input name={name} defaultValue={v[name] == null ? "" : String(v[name])} className={input} {...extraProps} />
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="bg-white rounded-xl border border-gray-100 p-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {campo("numeroEIR", "Nro. EIR")}
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Fecha y hora *</label>
          <input name="fecha" type="datetime-local" required defaultValue={isoALocalAR(v.fecha)} className={input} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Movimiento</label>
          <select name="movimiento" defaultValue={v.movimiento ?? "OTRO"} className={input}>
            {Object.entries(MOVIMIENTO_EIR_LABELS).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
        </div>
        {campo("contenedorNum", "Contenedor *", { required: true, placeholder: "MSKU1234567" })}
        {campo("tipoContenedor", "Tipo", { list: "eir-tipos" })}
        {campo("armador", "Armador", { list: "eir-armadores" })}
        {campo("tara", "Tara (kg)", { inputMode: "decimal" })}
        {campo("mgw", "MGW (kg)", { inputMode: "decimal" })}
        {campo("booking", "Booking")}
        {campo("buque", "Buque")}
        {campo("voyageNum", "Viaje (voyage)")}
        {campo("destino", "Destino")}
        {campo("camionPatente", "Patente camión")}
        {campo("choferNombre", "Chofer")}
        {campo("precintos", "Precintos")}
        <div className="sm:col-span-3 flex flex-col gap-1.5">
          <label className={labelCls}>Mercadería</label>
          <input name="mercaderia" defaultValue={v.mercaderia ?? ""} className={input} />
        </div>
        <div className="sm:col-span-3 flex flex-col gap-1.5">
          <label className={labelCls}>Observaciones / daños</label>
          <textarea name="observaciones" rows={2} defaultValue={v.observaciones ?? ""} className={`${input} resize-none`} />
        </div>
        {vehiculos && (
          <div className="flex flex-col gap-1.5">
            <label className={labelCls}>Camión vinculado</label>
            <select name="vehiculoId" defaultValue={v.vehiculoId ?? ""} className={input}>
              <option value="">— Automático por patente —</option>
              {vehiculos.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </div>
        )}
        {empleados && (
          <div className="flex flex-col gap-1.5">
            <label className={labelCls}>Chofer vinculado</label>
            <select name="empleadoId" defaultValue={v.empleadoId ?? ""} className={input}>
              <option value="">— Automático por nombre —</option>
              {empleados.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </div>
        )}
        <div className="sm:col-span-3 flex flex-col gap-1.5">
          <label className={labelCls}>Viaje asociado</label>
          <select name="viajeId" defaultValue={v.viajeId ?? ""} className={input}>
            <option value="">— Sin viaje —</option>
            {viajes.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>
      <datalist id="eir-tipos">{TIPOS_CONTENEDOR.map((t) => <option key={t} value={t} />)}</datalist>
      <datalist id="eir-armadores">{ARMADORES.map((a) => <option key={a} value={a} />)}</datalist>

      {error && <p className="mt-4 text-red-500 text-xs">{error}</p>}
      <div className="mt-6 flex gap-3">
        <button
          type="submit"
          disabled={guardando}
          className="bg-[#C9A84C] text-[#0F1A2E] font-bold px-6 py-2.5 rounded text-sm hover:bg-[#E8C96A] transition-colors disabled:opacity-60"
        >
          {guardando ? "Guardando..." : esEdicion ? "Guardar y marcar revisado" : "Registrar EIR"}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="border border-gray-200 text-[#4A5568] px-5 py-2.5 rounded text-sm hover:bg-gray-50 transition-colors"
        >
          Cancelar
        </button>
        {esEdicion && (
          <button type="button" onClick={onDelete} className="ml-auto text-xs text-red-600 hover:underline">
            Borrar
          </button>
        )}
      </div>
    </form>
  );
}
