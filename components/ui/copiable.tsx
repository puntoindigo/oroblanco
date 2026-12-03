"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/** Texto con botón para copiarlo al portapapeles (alias, CBU…). Al imprimir queda solo el texto. */
export function Copiable({ etiqueta, valor, className }: { etiqueta?: string; valor: string; className?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(valor).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        });
      }}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded hover:text-navy focus-visible:outline-2 focus-visible:outline-oro",
        className
      )}
      title={`Copiar${etiqueta ? ` ${etiqueta.toLowerCase()}` : ""}`}
      aria-label={`Copiar ${etiqueta ?? ""} ${valor}`.replace(/\s+/g, " ")}
    >
      {etiqueta && <span className="shrink-0">{etiqueta}</span>}
      <span className="truncate font-mono">{valor}</span>
      {ok ? (
        <Check className="size-3.5 shrink-0 text-green-600 print:hidden" aria-hidden />
      ) : (
        <Copy className="size-3.5 shrink-0 opacity-60 print:hidden" aria-hidden />
      )}
      <span className="sr-only" aria-live="polite">{ok ? "copiado" : ""}</span>
    </button>
  );
}
