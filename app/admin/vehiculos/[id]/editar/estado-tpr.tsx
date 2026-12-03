"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { ESTADOS_TPR } from "@/lib/constants";
import { fechaCorta } from "@/lib/vencimientos";
import { cn } from "@/lib/utils";

const ESTILO: Record<string, string> = {
  habilitado: "border-green-200 bg-green-50 text-green-800",
  pendiente: "border-amber-200 bg-amber-50 text-amber-800",
  no_registrado: "border-red-200 bg-red-50 text-red-700",
  no_va: "border-navy/10 bg-white text-acero",
  "": "border-red-200 bg-red-50 text-red-700",
};

/** Estado del vehículo en TPR (DocUX): se guarda al elegirlo, sin pasar por "Guardar cambios". */
type Docux = { fecha: string; detalle: string | null; listado: boolean } | null;

export default function EstadoTpr({ id, tpr, ultimoEir, docux }: { id: string; tpr: string | null; ultimoEir: string | null; docux?: Docux }) {
  const router = useRouter();
  const [valor, setValor] = useState(tpr ?? "");
  const [estado, setEstado] = useState<"" | "guardando" | "ok" | "error">("");

  async function cambiar(nuevo: string) {
    const antes = valor;
    setValor(nuevo);
    setEstado("guardando");
    const res = await fetch(`/api/vehiculos/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tpr: nuevo }),
    }).catch(() => null);
    if (!res?.ok) {
      setValor(antes);
      setEstado("error");
      return;
    }
    setEstado("ok");
    router.refresh();
  }

  return (
    <div className={cn("flex items-start gap-3 rounded-xl border px-4 py-3", ESTILO[valor] ?? ESTILO[""])}>
      <Building2 className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 text-sm">
        <label htmlFor="tpr-estado" className="font-semibold">Terminal TPR</label>
        <select
          id="tpr-estado"
          value={valor}
          onChange={(e) => cambiar(e.target.value)}
          disabled={estado === "guardando"}
          className="mt-1 block w-full rounded-lg border border-current/20 bg-white/70 px-2 py-1.5 text-sm text-navy focus:ring-2 focus:ring-oro"
        >
          <option value="">Sin indicar</option>
          {Object.entries(ESTADOS_TPR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <p className="mt-1 text-xs opacity-90" aria-live="polite">
          {estado === "guardando" ? "Guardando…" : estado === "ok" ? "Guardado." : estado === "error" ? "No se pudo guardar: probá de nuevo." : null}
          {estado !== "guardando" && ultimoEir && ` Último EIR en terminal: ${fechaCorta(ultimoEir)}.`}
          {estado !== "guardando" && ultimoEir && (valor === "no_va" || valor === "no_registrado") && " Ojo: tiene EIR, así que entró a la terminal."}
        </p>
        {docux && (
          <p className="mt-1 text-xs opacity-90">
            {docux.listado ? "Según DocUX" : "No figura en DocUX"} ({fechaCorta(docux.fecha)})
            {docux.detalle && `: ${docux.detalle}`}
          </p>
        )}
      </div>
    </div>
  );
}
