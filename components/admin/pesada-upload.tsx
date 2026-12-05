"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { achicarFoto, isoALocalAR } from "@/lib/imagen-cliente";
import PesadaLote from "@/components/admin/pesada-lote";
import type { Opcion, ViajeOpt } from "@/components/admin/eir-upload";
import { Camera, Images, Trash2 } from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ActionButton, actionClass } from "@/components/ui/action";
import { Field, FormActions, FormMessage, FormSection, Input, Select, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";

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
    <div className="max-w-4xl space-y-5">
      <Panel>
        <PanelHeader
          title="Foto del ticket de pesada"
          description={
            <>
              Una foto: revisás los datos antes de guardar. Varias: se guardan todas como “sin revisar” y se vinculan
              solas al viaje por contenedor o por patente y fecha.
            </>
          }
        />
        <div className="flex flex-col items-start gap-4 sm:flex-row">
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
            <label className={cn(actionClass("primary", "md"), "cursor-pointer", procesando && "pointer-events-none opacity-60")}>
              <Camera aria-hidden />
              {procesando ? "Leyendo ticket…" : preview ? "Otra foto" : "Sacar foto"}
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
            <img src={preview} alt="Ticket de pesada" className="max-h-64 w-full rounded-lg border border-navy/8 object-contain sm:w-auto" />
          )}
        </div>
        {error && <FormMessage className="mt-3">{error}</FormMessage>}
        {aviso && <FormMessage tone="warning" className="mt-3">{aviso}</FormMessage>}
      </Panel>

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
    <Field label={label} required={!!extraProps.required}>
      <Input name={name} defaultValue={v[name] == null ? "" : String(v[name])} {...extraProps} />
    </Field>
  );

  return (
    <form onSubmit={onSubmit}>
      <Panel>
        <FormSection title="Ticket" columns={3}>
          {campo("numeroTicket", "Nro. ticket")}
          <Field label="Fecha y hora" required>
            <Input name="fecha" type="datetime-local" required defaultValue={isoALocalAR(v.fecha)} />
          </Field>
          {campo("balanza", "Balanza")}
          {campo("operador", "Operador")}
        </FormSection>

        <FormSection title="Pesos" columns={3}>
          {campo("pesoBruto", "Peso bruto (kg)", { inputMode: "decimal", className: "tabular-nums" })}
          {campo("tara", "Tara (kg)", { inputMode: "decimal", className: "tabular-nums" })}
          {campo("pesoNeto", "Peso neto (kg)", { inputMode: "decimal", placeholder: "Se calcula si queda vacío", className: "tabular-nums" })}
        </FormSection>

        <FormSection title="Contenedor, camión y viaje" columns={3}>
          {campo("contenedorNum", "Contenedor", { placeholder: "Número de contenedor", className: "font-mono" })}
          {campo("camionPatente", "Patente camión")}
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
          <Field
            label="Viaje asociado"
            className="sm:col-span-2 lg:col-span-3"
            hint="Si el viaje no tiene peso VGM cargado, se completa con el peso bruto."
          >
            <Select name="viajeId" defaultValue={v.viajeId ?? ""}>
              <option value="">— Sin viaje —</option>
              {viajes.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Observaciones" className="sm:col-span-2 lg:col-span-3">
            <Textarea name="observaciones" rows={2} defaultValue={v.observaciones ?? ""} />
          </Field>
        </FormSection>

        {error && <FormMessage className="mt-4">{error}</FormMessage>}
        <FormActions>
          <ActionButton type="submit" size="md" disabled={guardando}>
            {guardando ? "Guardando..." : esEdicion ? "Guardar y marcar revisado" : "Registrar ticket"}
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
