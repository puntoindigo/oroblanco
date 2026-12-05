"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { ESTADO_VIAJE_LABELS } from "@/lib/constants";
import { cn } from "@/lib/utils";

// Mismo orden que COLUMNAS_OPERATIVAS de lib/rentabilidad.ts (el tablero de operaciones). No se importa
// de ahí porque ese módulo usa Prisma y esto corre en el navegador.
const ORDEN = ["PENDIENTE", "EN_CURSO", "EN_TPR", "EIR_RECIBIDO", "FACTURADO", "COBRADO"] as const;

/**
 * Estado siguiente de un viaje, en el orden del tablero de operaciones.
 * Un viaje sin contenedor no pasa por la terminal, así que de "En curso" salta "En TPR".
 */
export function siguienteEstado(estado: string, conContenedor: boolean): string | null {
  const orden = ORDEN as readonly string[];
  const i = orden.indexOf(estado);
  if (i < 0 || i >= orden.length - 1) return null;
  const sig = orden[i + 1];
  if (sig === "EN_TPR" && !conContenedor) return orden[i + 2] ?? null;
  return sig;
}

/** Texto del botón: verbos cortos para lo que pasa en la calle. */
function textoBoton(sig: string, conContenedor: boolean): string {
  if (sig === "EN_CURSO") return "Salió";
  if (sig === "EN_TPR") return "Llegó a la terminal";
  if (sig === "EIR_RECIBIDO") return conContenedor ? "EIR recibido" : "Entregado";
  if (sig === "FACTURADO") return "Facturado";
  if (sig === "COBRADO") return "Cobrado";
  return ESTADO_VIAJE_LABELS[sig] ?? sig;
}

/** Un solo botón para pasar el viaje al estado siguiente (PATCH /api/viajes/[id]). */
export default function ViajeAvanzar({
  id,
  estado,
  conContenedor,
  className,
}: {
  id: string;
  estado: string;
  conContenedor: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const sig = siguienteEstado(estado, conContenedor);
  if (!sig) return null;

  async function avanzar() {
    setEnviando(true);
    setError("");
    try {
      const res = await fetch(`/api/viajes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado: sig, desde: estado }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        // 409: otro cambio se adelantó; se trae el estado real para que el botón deje de estar viejo.
        if (res.status === 409) router.refresh();
        throw new Error(data?.error ?? "No se pudo cambiar el estado. Probá de nuevo.");
      }
      router.refresh();
      setEnviando(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cambiar el estado.");
      setEnviando(false);
    }
  }

  return (
    <div className={className}>
      <button
        onClick={avanzar}
        disabled={enviando}
        className={cn("btn-xl w-full bg-navy text-white hover:bg-navy-light disabled:opacity-60")}
        title={`Pasar a ${ESTADO_VIAJE_LABELS[sig] ?? sig}`}
      >
        {enviando ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null}
        {textoBoton(sig, conContenedor)}
        {!enviando && <ArrowRight className="size-5 text-oro" aria-hidden />}
      </button>
      {error && <p className="mt-1.5 text-sm text-red-600">{error}</p>}
    </div>
  );
}
