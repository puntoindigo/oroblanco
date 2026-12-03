import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Tarjeta/superficie del admin (Card). Usar `padded={false}` para meter tablas o listas a ras.
 * Distinto de ./card.tsx (primitivo shadcn genérico, sin la paleta Oro Blanco).
 */
export function Panel({
  className,
  padded = true,
  ...props
}: React.ComponentProps<"div"> & { padded?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-xl border border-navy/8 bg-white shadow-[0_1px_2px_rgba(15,26,46,0.04)]",
        padded && "p-4 sm:p-5",
        className
      )}
      {...props}
    />
  );
}

export function PanelHeader({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-acero">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-acero/80">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
