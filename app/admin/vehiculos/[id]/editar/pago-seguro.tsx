"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Confirmar a mano hasta cuándo está pago el seguro (si no hay recibo para subir, p. ej. débito
 * automático). Lo normal es subir el recibo en "Documentación": eso ya cuenta como pago.
 */
export default function PagoSeguro({ id, confirmadoHasta }: { id: string; confirmadoHasta: string | null }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState(confirmadoHasta ?? "");
  const [estado, setEstado] = useState<"" | "guardando" | "error">("");

  async function guardar(valor: string) {
    setEstado("guardando");
    const res = await fetch(`/api/vehiculos/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seguroPagoHasta: valor }),
    }).catch(() => null);
    if (!res?.ok) {
      setEstado("error");
      return;
    }
    setEstado("");
    setAbierto(false);
    router.refresh();
  }

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className="mt-1 text-xs font-semibold underline underline-offset-2">
        {confirmadoHasta ? "Cambiar la fecha confirmada" : "Confirmar el pago a mano"}
      </button>
    );
  }
  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        if (fecha) void guardar(fecha);
      }}
    >
      <label htmlFor={`pago-${id}`}>Pagado hasta</label>
      <input
        id={`pago-${id}`}
        type="date"
        value={fecha}
        onChange={(e) => setFecha(e.target.value)}
        required
        className="rounded-lg border border-current/20 bg-white/80 px-2 py-1 text-navy"
      />
      <button type="submit" disabled={estado === "guardando"} className="rounded-lg bg-navy px-2.5 py-1 font-semibold text-white disabled:opacity-60">
        {estado === "guardando" ? "Guardando…" : "Guardar"}
      </button>
      {confirmadoHasta && (
        <button type="button" onClick={() => guardar("")} disabled={estado === "guardando"} className="underline">
          Quitar
        </button>
      )}
      <button type="button" onClick={() => setAbierto(false)} className="opacity-70 hover:opacity-100">
        Cancelar
      </button>
      {estado === "error" && <span className="w-full text-red-700">No se pudo guardar: probá de nuevo.</span>}
      <span className="w-full opacity-80">Si tenés el recibo, mejor subilo en Documentación: queda como comprobante.</span>
    </form>
  );
}
