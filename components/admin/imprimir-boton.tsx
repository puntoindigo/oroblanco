"use client";

import { Printer } from "lucide-react";
import { ActionButton } from "@/components/ui/action";

/** Abre el diálogo de impresión del navegador (desde ahí se guarda como PDF). */
export default function ImprimirBoton({ label = "Imprimir / guardar PDF" }: { label?: string }) {
  return (
    <ActionButton size="md" onClick={() => window.print()}>
      <Printer aria-hidden /> {label}
    </ActionButton>
  );
}
