import * as React from "react";
import { cn } from "@/lib/utils";

/** Badge del admin. `tone` para colores de marca; `className` para colores ya definidos en lib/constants. */
export type PillTone = "neutral" | "oro" | "navy" | "success" | "warning" | "danger" | "info";

const TONES: Record<PillTone, string> = {
  neutral: "bg-gray-100 text-gray-700",
  oro: "bg-oro/15 text-[#7A6220]",
  navy: "bg-navy text-oro",
  success: "bg-green-100 text-green-800",
  warning: "bg-amber-100 text-amber-800",
  danger: "bg-red-100 text-red-700",
  info: "bg-blue-100 text-blue-800",
};

export function Pill({
  tone = "neutral",
  className,
  ...props
}: React.ComponentProps<"span"> & { tone?: PillTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4",
        // si viene className con colores propios, pisa el tono
        TONES[tone],
        className
      )}
      {...props}
    />
  );
}
