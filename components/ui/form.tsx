import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Campos de formulario del admin (paleta Oro Blanco, mobile-first). Son elementos nativos
 * (<input>, <select>, <textarea>) con estilo: aceptan exactamente las mismas props, así que
 * `name`, `defaultValue`, `onChange`, `required`, etc. se pasan tal cual.
 *
 *   <FormSection title="Datos">
 *     <Field label="Nombre" required><Input name="nombre" required /></Field>
 *     <Field label="Notas" span="full"><Textarea name="notas" /></Field>
 *   </FormSection>
 *   <FormActions>…</FormActions>
 *
 * Distinto de ./input.tsx / ./select.tsx (primitivos shadcn genéricos).
 */

/** Clase base de un control (input/select/textarea). Exportada para casos especiales. */
export const controlCls = cn(
  "w-full min-w-0 rounded-lg border border-navy/12 bg-white px-3 text-base text-navy shadow-[0_1px_1px_rgba(15,26,46,0.03)] transition-colors sm:text-sm",
  "placeholder:text-acero/50 hover:border-navy/20",
  "focus:border-oro focus:outline-none focus:ring-2 focus:ring-oro/25",
  "disabled:cursor-not-allowed disabled:bg-blanco disabled:text-acero",
  "aria-invalid:border-red-400 aria-invalid:ring-red-200"
);

export const labelCls = "text-[11px] font-semibold uppercase tracking-wider text-acero";

export function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  const isFile = type === "file";
  const isCheck = type === "checkbox" || type === "radio";
  if (isCheck) {
    return <input type={type} className={cn("size-4 rounded border-navy/20 accent-oro", className)} {...props} />;
  }
  return (
    <input
      type={type}
      className={cn(
        controlCls,
        isFile
          ? "py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-navy file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-oro hover:file:bg-navy-light"
          : "h-11 sm:h-10",
        className
      )}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className="relative">
      <select
        className={cn(controlCls, !props.multiple && "h-11 appearance-none pr-9 sm:h-10", props.multiple && "py-2", className)}
        {...props}
      >
        {children}
      </select>
      {!props.multiple && (
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-acero/70" aria-hidden />
      )}
    </div>
  );
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(controlCls, "min-h-20 resize-y py-2.5", className)} {...props} />;
}

/** Etiqueta + control + ayuda/error. `span="full"` ocupa las dos columnas de un FormSection. */
export function Field({
  label,
  htmlFor,
  required,
  hint,
  error,
  span,
  className,
  children,
}: {
  label?: React.ReactNode;
  htmlFor?: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  span?: "full";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", span === "full" && "sm:col-span-2", className)}>
      {label && (
        <label htmlFor={htmlFor} className={labelCls}>
          {label}
          {required && <span className="ml-0.5 text-oro">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-xs text-red-600">{error}</p>
      ) : hint ? (
        <p className="text-xs text-acero/80">{hint}</p>
      ) : null}
    </div>
  );
}

/** Checkbox con etiqueta al lado (área táctil grande). */
export function CheckField({
  label,
  hint,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & { label: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border border-navy/10 bg-white px-3 py-2.5 hover:bg-blanco", className)}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-oro" {...props} />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-navy">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-acero">{hint}</span>}
      </span>
    </label>
  );
}

/** Bloque de un formulario: título, descripción y grilla de campos (1 col en móvil, 2 desde sm). */
export function FormSection({
  title,
  description,
  action,
  columns = 2,
  className,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  columns?: 1 | 2 | 3;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("border-b border-navy/6 py-5 first:pt-0 last:border-b-0 last:pb-0", className)}>
      {(title || description || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="font-heading text-base font-semibold text-navy">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-acero">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div
        className={cn(
          "grid grid-cols-1 gap-4",
          columns === 2 && "sm:grid-cols-2",
          columns === 3 && "sm:grid-cols-2 lg:grid-cols-3"
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** Barra de botones al pie del formulario. En móvil los botones ocupan todo el ancho. */
export function FormActions({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "mt-6 flex flex-col-reverse gap-2 border-t border-navy/6 pt-5 sm:flex-row sm:items-center [&>*]:w-full sm:[&>*]:w-auto",
        className
      )}
    >
      {children}
    </div>
  );
}

/** Mensaje de error / éxito / info dentro de un formulario. */
export function FormMessage({
  tone = "error",
  className,
  children,
}: {
  tone?: "error" | "success" | "info" | "warning";
  className?: string;
  children: React.ReactNode;
}) {
  if (!children) return null;
  const tones = {
    error: "border-red-200 bg-red-50 text-red-700",
    success: "border-green-200 bg-green-50 text-green-800",
    info: "border-navy/10 bg-blanco text-navy-light",
    warning: "border-amber-200 bg-amber-50 text-amber-800",
  } as const;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("rounded-lg border px-3 py-2.5 text-sm", tones[tone], className)}>
      {children}
    </div>
  );
}
