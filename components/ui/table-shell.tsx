import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Wrapper de tablas del admin: superficie blanca, scroll horizontal en móvil y estilos de celda
 * consistentes. Se usa con <table> nativo para no tocar la lógica de cada listado:
 *
 *   <TableShell>
 *     <table className={tableCls}>
 *       <thead><tr className={theadRowCls}><th className={thCls}>…</th></tr></thead>
 *       <tbody className={tbodyCls}><tr className={rowCls(activo)}><td className={tdCls}>…</td></tr></tbody>
 *     </table>
 *   </TableShell>
 */
export function TableShell({
  className,
  children,
  footer,
  encabezadoFijo = true,
  ...props
}: React.ComponentProps<"div"> & { footer?: React.ReactNode; encabezadoFijo?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-navy/8 bg-white shadow-[0_1px_2px_rgba(15,26,46,0.04)]", className)} {...props}>
      {/* Encabezado fijo: la tabla scrollea adentro (alto máx. ≈ la pantalla) y los títulos de columna
          quedan pegados arriba. Sticky necesita que el que scrollea sea este div, no la página. */}
      <div
        className={cn(
          "overflow-x-auto",
          encabezadoFijo &&
            "max-h-[calc(100dvh-5rem)] overflow-y-auto md:max-h-[calc(100dvh-2rem)] [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-blanco [&_thead_th]:shadow-[inset_0_-1px_0_rgba(15,26,46,0.08)]"
        )}
      >
        {children}
      </div>
      {footer && <div className="border-t border-navy/5 bg-blanco/60 px-4 py-2.5 text-xs text-acero">{footer}</div>}
    </div>
  );
}

export const tableCls = "w-full text-sm";
export const theadRowCls = "border-b border-navy/8 bg-blanco";
export const thCls = "px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-acero whitespace-nowrap";
export const tbodyCls = "divide-y divide-navy/5";
export const tdCls = "px-4 py-3 align-middle";

/** Clase de fila; resalta la fila activa de la navegación por teclado (↑/↓). */
export function rowCls(active = false, className?: string) {
  return cn(
    "transition-colors",
    active ? "bg-oro/10 outline outline-1 -outline-offset-1 outline-oro/40" : "hover:bg-blanco",
    className
  );
}

/** Encabezado simple a partir de una lista de títulos. */
export function TableHead({ headers, className }: { headers: (string | { label: string; className?: string })[]; className?: string }) {
  return (
    <thead>
      <tr className={cn(theadRowCls, className)}>
        {headers.map((h, i) => {
          const label = typeof h === "string" ? h : h.label;
          const cls = typeof h === "string" ? undefined : h.className;
          return (
            <th key={`${label}-${i}`} className={cn(thCls, cls)}>
              {label}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}
