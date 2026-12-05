"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MOVIMIENTO_EIR_LABELS, TIPOS_CONTENEDOR, ARMADORES } from "@/lib/constants";
import { achicarFoto, isoALocalAR } from "@/lib/imagen-cliente";
import EirLote from "@/components/admin/eir-lote";
import { Camera, Images, Trash2 } from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ActionButton, actionClass } from "@/components/ui/action";
import { Field, FormActions, FormMessage, FormSection, Input, Select, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";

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
    <div className="max-w-4xl space-y-5">
      <Panel>
        <PanelHeader
          title="Foto del EIR"
          description={
            <>
              Una foto: revisás los datos antes de guardar. Varias: se guardan todas como “sin revisar” y se
              vinculan solas al viaje con el mismo contenedor.
            </>
          }
        />
        <div className="flex flex-col items-start gap-4 sm:flex-row">
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
            <label className={cn(actionClass("primary", "md"), "cursor-pointer", procesando && "pointer-events-none opacity-60")}>
              <Camera aria-hidden />
              {procesando ? "Leyendo EIR…" : preview ? "Otra foto" : "Sacar foto"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                disabled={procesando}
                onChange={(e) => onArchivos(e.target.files)}
              />
            </label>
            <label className={cn(actionClass("secondary", "md"), "cursor-pointer", procesando && "pointer-events-none opacity-60")}>
              <Images aria-hidden />
              Subir varias fotos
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
            <img src={preview} alt="EIR" className="max-h-64 w-full rounded-lg border border-navy/8 object-contain sm:w-auto" />
          )}
        </div>
        {error && <FormMessage className="mt-3">{error}</FormMessage>}
        {aviso && <FormMessage tone="warning" className="mt-3">{aviso}</FormMessage>}
      </Panel>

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
    <Field label={label} required={!!extraProps.required}>
      <Input name={name} defaultValue={v[name] == null ? "" : String(v[name])} {...extraProps} />
    </Field>
  );

  return (
    <form onSubmit={onSubmit}>
      <Panel>
        <FormSection title="Movimiento" columns={3}>
          {campo("numeroEIR", "Nro. EIR")}
          <Field label="Fecha y hora" required>
            <Input name="fecha" type="datetime-local" required defaultValue={isoALocalAR(v.fecha)} />
          </Field>
          <Field label="Movimiento">
            <Select name="movimiento" defaultValue={v.movimiento ?? "OTRO"}>
              {Object.entries(MOVIMIENTO_EIR_LABELS).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </Select>
          </Field>
        </FormSection>

        <FormSection title="Contenedor" columns={3}>
          {campo("contenedorNum", "Contenedor", { required: true, placeholder: "Número de contenedor", className: "font-mono" })}
          {campo("tipoContenedor", "Tipo", { list: "eir-tipos" })}
          {campo("armador", "Armador", { list: "eir-armadores" })}
          {campo("tara", "Tara (kg)", { inputMode: "decimal" })}
          {campo("mgw", "MGW (kg)", { inputMode: "decimal" })}
          {campo("booking", "Booking")}
          {campo("buque", "Buque")}
          {campo("voyageNum", "Viaje (voyage)")}
          {campo("destino", "Destino")}
          {campo("precintos", "Precintos")}
          <Field label="Mercadería" className="sm:col-span-2 lg:col-span-3">
            <Input name="mercaderia" defaultValue={v.mercaderia ?? ""} />
          </Field>
          <Field label="Observaciones / daños" className="sm:col-span-2 lg:col-span-3">
            <Textarea name="observaciones" rows={2} defaultValue={v.observaciones ?? ""} />
          </Field>
        </FormSection>

        <FormSection title="Camión, chofer y viaje" columns={3}>
          {campo("camionPatente", "Patente camión")}
          {campo("choferNombre", "Chofer")}
          {vehiculos && (
            <Field label="Camión vinculado">
              <Select name="vehiculoId" defaultValue={v.vehiculoId ?? ""}>
                <option value="">— Automático por patente —</option>
                {vehiculos.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </Select>
            </Field>
          )}
          {empleados && (
            <Field label="Chofer vinculado">
              <Select name="empleadoId" defaultValue={v.empleadoId ?? ""}>
                <option value="">— Automático por nombre —</option>
                {empleados.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Viaje asociado" className="sm:col-span-2 lg:col-span-3">
            <Select name="viajeId" defaultValue={v.viajeId ?? ""}>
              <option value="">— Sin viaje —</option>
              {viajes.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </Select>
          </Field>
        </FormSection>
        <datalist id="eir-tipos">{TIPOS_CONTENEDOR.map((t) => <option key={t} value={t} />)}</datalist>
        <datalist id="eir-armadores">{ARMADORES.map((a) => <option key={a} value={a} />)}</datalist>

        {error && <FormMessage className="mt-4">{error}</FormMessage>}
        <FormActions>
          <ActionButton type="submit" size="md" disabled={guardando}>
            {guardando ? "Guardando..." : esEdicion ? "Guardar y marcar revisado" : "Registrar EIR"}
          </ActionButton>
          <ActionButton variant="secondary" size="md" onClick={() => router.back()}>
            Cancelar
          </ActionButton>
          {esEdicion && (
            <ActionButton variant="danger" size="md" onClick={onDelete} className="sm:ml-auto">
              <Trash2 aria-hidden /> Borrar
            </ActionButton>
          )}
        </FormActions>
      </Panel>
    </form>
  );
}
