"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, PencilLine } from "lucide-react";
import { ActionButton } from "@/components/ui/action";
import { Field, Input } from "@/components/ui/form";
import { PROVINCIAS } from "@/lib/constants";
import { SIN_REGISTRAR } from "@/lib/viajes-archivo";

// Archivo de un viaje (lib/viajes-archivo.ts): botón "Archivar" en el detalle de cualquier viaje y, si ya está
// archivado, banda con el motivo + "Desarchivar" y "Completar datos" (origen/destino/fecha y desarchiva).

async function patch(id: string, body: Record<string, unknown>): Promise<string | null> {
  const res = await fetch(`/api/viajes/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return null;
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  return j.error ?? "No se pudo guardar.";
}

/** Botón "Archivar" (pide un motivo opcional). */
export function ArchivarViaje({ id }: { id: string }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function archivar() {
    setGuardando(true);
    setError("");
    const err = await patch(id, { archivado: true, archivadoMotivo: motivo });
    setGuardando(false);
    if (err) return setError(err);
    setAbierto(false);
    router.refresh();
  }

  if (!abierto) {
    return (
      <ActionButton variant="secondary" onClick={() => setAbierto(true)}>
        <Archive aria-hidden /> Archivar
      </ActionButton>
    );
  }
  return (
    <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
      <Field label="Motivo (opcional)" htmlFor="archivo-motivo" className="min-w-48 flex-1">
        <Input id="archivo-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
      </Field>
      <ActionButton onClick={archivar} disabled={guardando}>
        {guardando ? "Archivando…" : "Archivar"}
      </ActionButton>
      <ActionButton variant="ghost" onClick={() => setAbierto(false)} disabled={guardando}>
        Cancelar
      </ActionButton>
      {error && <p className="w-full text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** "2026-11-05" (UTC, como se guardan las fechas de viaje) o "". */
function isoDia(d: Date | string | null | undefined): string {
  return d ? new Date(d).toISOString().slice(0, 10) : "";
}

/** Banda de un viaje archivado: motivo + Desarchivar + Completar datos. */
export function BandaArchivado({
  id,
  motivo,
  origen,
  destino,
  fecha,
}: {
  id: string;
  motivo: string | null;
  origen: string;
  destino: string;
  fecha: Date | string | null;
}) {
  const router = useRouter();
  const [completando, setCompletando] = useState(false);
  const [o, setO] = useState(origen === SIN_REGISTRAR ? "" : origen);
  const [d, setD] = useState(destino === SIN_REGISTRAR ? "" : destino);
  const [f, setF] = useState(isoDia(fecha));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function guardar(body: Record<string, unknown>) {
    setGuardando(true);
    setError("");
    const err = await patch(id, { ...body, archivado: false });
    setGuardando(false);
    if (err) return setError(err);
    setCompletando(false);
    router.refresh();
  }

  function completar(e: React.FormEvent) {
    e.preventDefault();
    if (!o.trim() || !d.trim()) return setError("Completá origen y destino.");
    void guardar({ origen: o.trim(), destino: d.trim(), fecha: f || null });
  }

  return (
    <div role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">Archivado:</span> {motivo || "sin motivo"}
        </p>
        {!completando && (
          <div className="flex flex-wrap gap-2">
            <ActionButton variant="secondary" onClick={() => guardar({})} disabled={guardando}>
              <ArchiveRestore aria-hidden /> Desarchivar
            </ActionButton>
            <ActionButton onClick={() => setCompletando(true)} disabled={guardando}>
              <PencilLine aria-hidden /> Completar datos
            </ActionButton>
          </div>
        )}
      </div>
      {completando && (
        <form onSubmit={completar} className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Origen" htmlFor="archivo-origen" required>
            <Input id="archivo-origen" value={o} onChange={(e) => setO(e.target.value)} list="archivo-provincias" autoFocus />
          </Field>
          <Field label="Destino" htmlFor="archivo-destino" required>
            <Input id="archivo-destino" value={d} onChange={(e) => setD(e.target.value)} list="archivo-provincias" />
          </Field>
          <Field label="Fecha" htmlFor="archivo-fecha">
            <Input id="archivo-fecha" type="date" value={f} onChange={(e) => setF(e.target.value)} />
          </Field>
          <datalist id="archivo-provincias">
            {PROVINCIAS.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            <ActionButton type="submit" disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar y desarchivar"}
            </ActionButton>
            <ActionButton variant="ghost" onClick={() => setCompletando(false)} disabled={guardando}>
              Cancelar
            </ActionButton>
          </div>
        </form>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
