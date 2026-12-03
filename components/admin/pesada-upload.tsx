"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { achicarFoto, isoALocalAR } from "@/lib/imagen-cliente";
import PesadaLote from "@/components/admin/pesada-lote";
import type { Opcion, ViajeOpt } from "@/components/admin/eir-upload";

export type PesadaValores = {
  id?: string;
  numeroTicket?: string | null;
  fecha?: string | null;
  pesoBruto?: number | null;
  tara?: number | null;
  pesoNeto?: number | null;
  contenedorNum?: string | null;
  camionPatente?: string | null;
  balanza?: string | null;
  operador?: string | null;
  observaciones?: string | null;
  viajeId?: string | null;
  vehiculoId?: string | null;
};

const input =
  "border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-[#C9A84C] transition-colors text-[#0F1A2E] placeholder:text-gray-400 w-full";
const labelCls = "text-[#4A5568] text-xs font-medium uppercase tracking-wider";

/** Alta: una foto → OCR → formulario precargado; varias → lote guardado "sin revisar". */
export default function PesadaUpload({ viajes, viajeIdInicial }: { viajes: ViajeOpt[]; viajeIdInicial?: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [valores, setValores] = useState<PesadaValores | null>(null);
  const [extra, setExtra] = useState<{ archivoUrl: string | null; ocrRaw: unknown } | null>(null);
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
        <PesadaLote files={lote} viajeId={viajeIdInicial} onCerrar={() => setLote(null)} />
      </div>
    );
  }

  async function onFoto(file: File) {
    setError("");
    setAviso("");
    setProcesando(true);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(file));
    try {
      const fd = new FormData();
      fd.append("foto", await achicarFoto(file), "pesada.jpg");
      const res = await fetch("/api/pesadas/ocr", { method: "POST", body: fd });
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
        <label className={labelCls}>Foto del ticket de pesada</label>
        <p className="text-xs text-[#4A5568] mt-1">
          Una foto: revisás los datos antes de guardar. Varias: se guardan todas como “sin revisar” y se vinculan
          solas al viaje por contenedor o por patente y fecha.
        </p>
        <div className="mt-2 flex flex-col sm:flex-row gap-4 items-start">
          <div className="flex flex-wrap gap-2">
            <label className="cursor-pointer bg-[#C9A84C] text-[#0F1A2E] font-bold px-5 py-2.5 rounded text-sm hover:bg-[#E8C96A] transition-colors">
              {procesando ? "Leyendo ticket…" : preview ? "📷 Otra foto" : "📷 Sacar foto"}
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
            <img src={preview} alt="Ticket de pesada" className="max-h-64 rounded border border-gray-100" />
          )}
        </div>
        {error && <p className="mt-3 text-red-500 text-xs">{error}</p>}
        {aviso && <p className="mt-3 text-amber-700 text-xs">{aviso}</p>}
      </div>

      {valores && (
        <PesadaForm valores={valores} viajes={viajes} archivoUrl={extra?.archivoUrl ?? null} ocrRaw={extra?.ocrRaw} />
      )}
    </div>
  );
}

/** Formulario de ticket: alta (POST /api/pesadas) o revisión (PUT /api/pesadas/[id]). */
export function PesadaForm({
  valores,
  viajes,
  archivoUrl,
  ocrRaw,
  vehiculos,
}: {
  valores: PesadaValores;
  viajes: ViajeOpt[];
  archivoUrl?: string | null;
  ocrRaw?: unknown;
  vehiculos?: Opcion[];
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
    if (!esEdicion) {
      body.archivoUrl = archivoUrl ?? null;
      body.ocrRaw = ocrRaw ?? null;
    }
    try {
      const res = await fetch(esEdicion ? `/api/pesadas/${valores.id}` : "/api/pesadas", {
        method: esEdicion ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Error al guardar");
      router.push("/admin/pesadas");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
      setGuardando(false);
    }
  }

  async function onDelete() {
    if (!valores.id || !confirm("¿Borrar este ticket de pesada?")) return;
    await fetch(`/api/pesadas/${valores.id}`, { method: "DELETE" });
    router.push("/admin/pesadas");
    router.refresh();
  }

  const v = valores;
  const campo = (name: keyof PesadaValores, label: string, extraProps: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="flex flex-col gap-1.5">
      <label className={labelCls}>{label}</label>
      <input name={name} defaultValue={v[name] == null ? "" : String(v[name])} className={input} {...extraProps} />
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="bg-white rounded-xl border border-gray-100 p-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {campo("numeroTicket", "Nro. ticket")}
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Fecha y hora *</label>
          <input name="fecha" type="datetime-local" required defaultValue={isoALocalAR(v.fecha)} className={input} />
        </div>
        {campo("balanza", "Balanza")}
        {campo("pesoBruto", "Peso bruto (kg)", { inputMode: "decimal" })}
        {campo("tara", "Tara (kg)", { inputMode: "decimal" })}
        {campo("pesoNeto", "Peso neto (kg)", { inputMode: "decimal", placeholder: "Se calcula si queda vacío" })}
        {campo("contenedorNum", "Contenedor", { placeholder: "MSKU1234567" })}
        {campo("camionPatente", "Patente camión")}
        {campo("operador", "Operador")}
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
        <div className="sm:col-span-3 flex flex-col gap-1.5">
          <label className={labelCls}>Observaciones</label>
          <textarea name="observaciones" rows={2} defaultValue={v.observaciones ?? ""} className={`${input} resize-none`} />
        </div>
        <div className="sm:col-span-3 flex flex-col gap-1.5">
          <label className={labelCls}>Viaje asociado</label>
          <select name="viajeId" defaultValue={v.viajeId ?? ""} className={input}>
            <option value="">— Sin viaje —</option>
            {viajes.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
          <p className="text-[11px] text-[#4A5568]">Si el viaje no tiene peso VGM cargado, se completa con el peso bruto.</p>
        </div>
      </div>

      {error && <p className="mt-4 text-red-500 text-xs">{error}</p>}
      <div className="mt-6 flex gap-3">
        <button
          type="submit"
          disabled={guardando}
          className="bg-[#C9A84C] text-[#0F1A2E] font-bold px-6 py-2.5 rounded text-sm hover:bg-[#E8C96A] transition-colors disabled:opacity-60"
        >
          {guardando ? "Guardando..." : esEdicion ? "Guardar y marcar revisado" : "Registrar ticket"}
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
