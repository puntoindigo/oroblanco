"use client";

import { useState } from "react";
import { Check, Copy, Download, MessageCircle } from "lucide-react";
import { ActionButton, actionClass } from "@/components/ui/action";

/** Descargar la planilla para la productora, copiar el resumen y abrirlo en el WhatsApp del usuario. */
export default function AccionesSeguros({ resumen }: { resumen: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <>
      <a href="/api/seguros/planilla" download className={actionClass("primary", "md")}>
        <Download aria-hidden /> Descargar planilla
      </a>
      <ActionButton
        variant="secondary"
        size="md"
        onClick={() =>
          navigator.clipboard?.writeText(resumen).then(() => {
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1800);
          })
        }
      >
        {copiado ? <Check aria-hidden /> : <Copy aria-hidden />} {copiado ? "Copiado" : "Copiar resumen"}
      </ActionButton>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(resumen)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={actionClass("ghost", "md")}
        aria-label="Abrir el resumen en WhatsApp"
      >
        <MessageCircle aria-hidden /> WhatsApp
      </a>
    </>
  );
}
