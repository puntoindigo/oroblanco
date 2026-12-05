"use client";

import { useRef, useState } from "react";
import { Camera, Check, Loader2, Paperclip } from "lucide-react";
import { achicarFoto } from "@/lib/imagen-cliente";
import { TIPOS_GASTO } from "@/lib/constants";
import type { LecturaGasto } from "@/lib/gastos-ocr";
import { Panel } from "@/components/ui/panel";
import { ActionButton, actionClass } from "@/components/ui/action";
import { Field, FormActions, FormMessage, Input, Select } from "@/components/ui/form";

type Vehiculo = { id: string; patente: string; marca: string; modelo: string };

type Borrador = {
  monto: string;
  fecha: string;
  tipo: string;
  descripcion: string;
  vehiculoId: string;
  proveedorCuit: string;
  nroComprobante: string;
};

const hoy = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

function borradorDesde(l: LecturaGasto | null, vehiculoId: string | null): Borrador {
  return {
    monto: l?.monto != null ? String(l.monto) : "",
    fecha: l?.fecha ?? hoy(),
    tipo: l?.tipo ?? "OTRO",
    descripcion: l?.descripcion ?? "",
    vehiculoId: vehiculoId ?? "",
    proveedorCuit: l?.cuit ?? "",
    nroComprobante: l?.nroComprobante ?? "",
  };
}

/**
 * Gasto rápido: foto del ticket → IA lee monto/fecha/proveedor/tipo/patente → confirmar → listo.
 * `onGuardado` recibe el gasto creado (con los includes de la lista).
 */
export default function GastoTicket({ vehiculos, onGuardado }: { vehiculos: Vehiculo[]; onGuardado: (g: unknown) => void }) {
  const camara = useRef<HTMLInputElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [avisos, setAvisos] = useState<string[]>([]);
  const [hecho, setHecho] = useState("");
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const [comprobanteUrl, setComprobanteUrl] = useState<string | null>(null);

  function reset() {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setBorrador(null);
    setComprobanteUrl(null);
    setAvisos([]);
    setError("");
  }

  async function onArchivo(file: File | undefined) {
    if (!file) return;
    reset();
    setHecho("");
    setLeyendo(true);
    const esPdf = file.type === "application/pdf";
    if (!esPdf) setPreview(URL.createObjectURL(file));
    try {
      const fd = new FormData();
      fd.append("foto", esPdf ? file : await achicarFoto(file), esPdf ? "ticket.pdf" : "ticket.jpg");
      const res = await fetch("/api/gastos/ocr", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo leer el ticket");
      setBorrador(borradorDesde(data.lectura, data.vehiculoId));
      setComprobanteUrl(data.comprobanteUrl ?? null);
      setAvisos(Array.isArray(data.avisos) ? data.avisos : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer el ticket");
      setBorrador(borradorDesde(null, null));
    } finally {
      setLeyendo(false);
      if (camara.current) camara.current.value = "";
      if (archivo.current) archivo.current.value = "";
    }
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!borrador) return;
    setGuardando(true);
    setError("");
    try {
      const res = await fetch("/api/gastos/ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...borrador,
          monto: borrador.monto.replace(",", "."),
          proveedorCuit: borrador.proveedorCuit.replace(/\D/g, "") || null,
          comprobanteUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar");
      onGuardado(data.gasto);
      const f = data.factura as { tipo: string; puntoVenta: string; numero: string } | null;
      setHecho(f ? `Gasto guardado y conciliado con ${f.tipo} ${f.puntoVenta}-${f.numero}.` : "Gasto guardado.");
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  }

  const set = (k: keyof Borrador) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setBorrador((b) => (b ? { ...b, [k]: e.target.value } : b));

  const inputs = (
    <>
      <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => onArchivo(e.target.files?.[0])} />
      <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden"
        onChange={(e) => onArchivo(e.target.files?.[0])} />
    </>
  );

  if (!borrador && !leyendo) {
    return (
      <Panel className="mb-4">
        {inputs}
        <button type="button" onClick={() => camara.current?.click()}
          className={actionClass("primary", "md", "h-14 w-full text-base")}>
          <Camera className="size-5" aria-hidden /> Sacar foto del ticket
        </button>
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-xs text-acero">Combustible, peajes, gomería, taller: se lee solo.</p>
          <button type="button" onClick={() => archivo.current?.click()}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-navy-light hover:text-oro">
            <Paperclip className="size-3.5" aria-hidden /> Elegir archivo
          </button>
        </div>
        {hecho && <FormMessage tone="success" className="mt-3"><Check className="mr-1 inline size-4" aria-hidden />{hecho}</FormMessage>}
        {error && <FormMessage className="mt-3">{error}</FormMessage>}
      </Panel>
    );
  }

  return (
    <Panel className="mb-4">
      {inputs}
      <div className="flex gap-3">
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element -- blob: local del navegador
          <img src={preview} alt="Ticket" className="h-24 w-20 shrink-0 rounded-lg border border-navy/10 object-cover" />
        )}
        <div className="min-w-0 flex-1">
          {leyendo ? (
            <p className="flex items-center gap-2 py-2 text-sm text-navy">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Leyendo el ticket…
            </p>
          ) : (
            <>
              <p className="font-heading text-base font-semibold text-navy">Confirmá el gasto</p>
              <p className="text-xs text-acero">Revisá lo leído y guardá.</p>
            </>
          )}
        </div>
      </div>

      {borrador && !leyendo && (
        <form onSubmit={guardar} className="mt-4">
          {avisos.map((a) => <FormMessage key={a} tone="warning" className="mb-2">{a}</FormMessage>)}
          {error && <FormMessage className="mb-2">{error}</FormMessage>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Monto" required>
              <Input inputMode="decimal" value={borrador.monto} onChange={set("monto")} required placeholder="0" autoFocus={!borrador.monto}
                className="font-semibold" />
            </Field>
            <Field label="Fecha" required>
              <Input type="date" value={borrador.fecha} onChange={set("fecha")} required />
            </Field>
            <Field label="Tipo">
              <Select value={borrador.tipo} onChange={set("tipo")}>
                {Object.entries(TIPOS_GASTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Vehículo">
              <Select value={borrador.vehiculoId} onChange={set("vehiculoId")}>
                <option value="">—</option>
                {vehiculos.map((v) => <option key={v.id} value={v.id}>{v.patente}</option>)}
              </Select>
            </Field>
            <Field label="Descripción" required className="col-span-2 sm:col-span-4">
              <Input value={borrador.descripcion} onChange={set("descripcion")} required maxLength={500} />
            </Field>
          </div>
          <details className="mt-3 text-sm" open={!!(borrador.proveedorCuit || borrador.nroComprobante)}>
            <summary className="cursor-pointer text-xs font-medium text-acero">Proveedor y comprobante</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="CUIT proveedor">
                <Input inputMode="numeric" value={borrador.proveedorCuit} onChange={set("proveedorCuit")} placeholder="30-12345678-9" />
              </Field>
              <Field label="Nº comprobante">
                <Input value={borrador.nroComprobante} onChange={set("nroComprobante")} maxLength={100} />
              </Field>
            </div>
          </details>
          <FormActions className="mt-4 pt-4">
            <button type="button" onClick={reset} className={actionClass("ghost", "md")}>Cancelar</button>
            <ActionButton type="submit" variant="primary" size="md" disabled={guardando} className="h-12 sm:h-10">
              {guardando ? "Guardando…" : "Guardar gasto"}
            </ActionButton>
          </FormActions>
        </form>
      )}
    </Panel>
  );
}
