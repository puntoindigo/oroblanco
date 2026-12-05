"use client";

// Piezas de UI del dictado por voz (lib/hooks/useDictado.ts): aviso de error con instrucciones
// y botones grandes "Detener" / "Cancelar" mientras el micrófono está prendido.
import { MicOff, Square, X } from "lucide-react";
import type { ErrorDictado, EstadoDictado } from "@/lib/hooks/useDictado";

export function AvisoDictado({ error, onCerrar }: { error: ErrorDictado | null; onCerrar?: () => void }) {
  if (!error) return null;
  const leve = error.tipo === "silencio";
  return (
    <div
      role="alert"
      className={
        leve
          ? "flex items-start gap-2 rounded-lg border border-navy/10 bg-blanco px-3 py-2 text-sm text-navy-light"
          : "flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
      }
    >
      <MicOff className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{error.mensaje}</p>
        {error.ayuda && <p className="mt-1 text-xs leading-relaxed">{error.ayuda}</p>}
      </div>
      {onCerrar && (
        <button type="button" onClick={onCerrar} aria-label="Cerrar aviso" className="-m-1 shrink-0 rounded p-1 hover:bg-black/5">
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** Botones mientras el micrófono está activo. "Detener" usa lo dictado; "Cancelar" lo descarta. */
export function ControlesDictado({
  estado,
  onDetener,
  onCancelar,
}: {
  estado: EstadoDictado;
  onDetener: () => void;
  onCancelar: () => void;
}) {
  if (estado === "inactivo") return null;
  return (
    <div className="flex w-full gap-2">
      {estado === "escuchando" && (
        <button
          type="button"
          onClick={onDetener}
          className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-navy text-base font-semibold text-white transition-colors hover:bg-navy-light active:scale-[0.98]"
        >
          <Square className="size-4 fill-current" aria-hidden /> Detener
        </button>
      )}
      <button
        type="button"
        onClick={onCancelar}
        className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg border border-navy/15 bg-white text-base font-medium text-navy-light transition-colors hover:bg-blanco active:scale-[0.98]"
      >
        <X className="size-4" aria-hidden /> Cancelar
      </button>
    </div>
  );
}

export function textoEstadoDictado(estado: EstadoDictado, parcial: string, reposo: string): string {
  if (estado === "pidiendo") return "Activando el micrófono…";
  if (estado === "escuchando") return parcial || "Te escucho… hablá ahora";
  return reposo;
}
