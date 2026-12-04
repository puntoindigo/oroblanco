"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { ActionButton } from "@/components/ui/action";

type VehiculoTelepase = {
  id: string;
  patente: string;
  marca: string;
  modelo: string;
  tipo: string;
  anio: number | null;
  telepase?: string | null;
  telepaseAlta?: Date | string | null;
  choferes: string[];
};

const aISO = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const hoyISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

/** Tag de TelePASE de un vehículo: número y fecha de alta, con los datos del vehículo a la vista. */
export default function TelepaseModal({
  vehiculo: v,
  onCerrar,
  onGuardado,
}: {
  vehiculo: VehiculoTelepase;
  onCerrar: () => void;
  onGuardado: (id: string, telepase: string | null, telepaseAlta: string | null) => void;
}) {
  const [tag, setTag] = useState(v.telepase ?? "");
  const [alta, setAlta] = useState(aISO(v.telepaseAlta) || (v.telepase ? "" : hoyISO()));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function guardar(telepase: string, telepaseAlta: string) {
    setGuardando(true);
    setError("");
    const res = await fetch(`/api/vehiculos/${v.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ telepase, telepaseAlta }),
    }).catch(() => null);
    setGuardando(false);
    if (!res?.ok) {
      const j = await res?.json().catch(() => ({}));
      setError(j?.error ?? "No se pudo guardar: probá de nuevo.");
      return;
    }
    const t = telepase.trim() || null;
    onGuardado(v.id, t, t && telepaseAlta ? `${telepaseAlta}T00:00:00.000Z` : null);
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>TelePASE · <span className="font-mono">{v.patente}</span></DialogTitle>
          <DialogDescription>
            {v.marca} {v.modelo} · {[v.tipo, v.anio].filter(Boolean).join(" · ")}
            <br />
            Chofer: {v.choferes.length ? v.choferes.join(", ") : "sin asignar"}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            guardar(tag, tag.trim() ? alta : "");
          }}
          className="grid gap-3"
        >
          <Field label="Número de tag">
            <Input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Número del dispositivo" className="font-mono" autoFocus />
          </Field>
          <Field label="Fecha de alta">
            <Input type="date" value={alta} max={hoyISO()} onChange={(e) => setAlta(e.target.value)} />
          </Field>
          {error && <FormMessage>{error}</FormMessage>}
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton type="submit" size="md" disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar"}
            </ActionButton>
            <ActionButton variant="secondary" size="md" onClick={onCerrar}>
              Cancelar
            </ActionButton>
            {v.telepase && (
              <button
                type="button"
                disabled={guardando}
                onClick={() => confirm(`¿Quitar el tag de TelePASE de ${v.patente}?`) && guardar("", "")}
                className="ml-auto text-xs font-semibold text-red-700 hover:underline"
              >
                Quitar tag
              </button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
