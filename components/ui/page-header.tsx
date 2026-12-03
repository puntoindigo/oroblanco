import * as React from "react";
import { cn } from "@/lib/utils";

/** Contenedor estándar de una página del admin (márgenes mobile-first y ancho máximo). */
export function PageContainer({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-6 lg:px-8", className)} {...props} />;
}

/** Título de página + subtítulo + acciones. En móvil las acciones bajan debajo del título. */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-[1.7rem]">{title}</h1>
        {description && <div className="mt-1 text-sm text-acero">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
