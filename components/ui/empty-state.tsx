import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

/** Estado vacío uniforme: ícono, título, texto y acción opcional. */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
  compact = false,
}: {
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  /** Versión chica, para dentro de una tabla o panel. */
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "px-4 py-8" : "rounded-xl border border-dashed border-navy/15 bg-white px-6 py-12",
        className
      )}
    >
      <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-oro/12 text-oro">
        <Icon className="size-5" aria-hidden />
      </div>
      <p className="text-sm font-semibold text-navy">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-acero">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Estado de carga uniforme (esqueleto de tabla). */
export function LoadingState({ rows = 5, label = "Cargando…", className }: { rows?: number; label?: string; className?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("overflow-hidden rounded-xl border border-navy/8 bg-white", className)}
    >
      <span className="sr-only">{label}</span>
      <div className="h-10 border-b border-navy/5 bg-blanco" />
      <div className="divide-y divide-navy/5">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3.5">
            <div className="h-3 w-1/4 animate-pulse rounded bg-navy/8" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-navy/6" />
            <div className="ml-auto h-3 w-16 animate-pulse rounded bg-navy/6" />
          </div>
        ))}
      </div>
    </div>
  );
}
