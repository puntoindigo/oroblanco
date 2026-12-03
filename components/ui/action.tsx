import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Botones del admin (Button). `ActionLink` para navegación, `ActionButton` para acciones. */
export type ActionVariant = "primary" | "secondary" | "dark" | "ghost" | "danger";
export type ActionSize = "sm" | "md";

const VARIANTS: Record<ActionVariant, string> = {
  primary: "bg-oro text-navy font-semibold hover:bg-oro-light",
  secondary: "border border-navy/12 bg-white text-navy-light hover:bg-blanco hover:border-navy/20",
  dark: "bg-navy text-white font-semibold hover:bg-navy-light",
  ghost: "text-navy-light hover:bg-navy/5",
  danger: "text-red-600 hover:bg-red-50",
};

const SIZES: Record<ActionSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
};

export function actionClass(variant: ActionVariant = "primary", size: ActionSize = "sm", className?: string) {
  return cn(
    "inline-flex shrink-0 items-center justify-center rounded-lg whitespace-nowrap transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-oro/60 focus-visible:ring-offset-1",
    "disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
    VARIANTS[variant],
    SIZES[size],
    className
  );
}

type Common = { variant?: ActionVariant; size?: ActionSize };

export function ActionLink({
  variant,
  size,
  className,
  ...props
}: React.ComponentProps<typeof Link> & Common) {
  return <Link className={actionClass(variant, size, className)} {...props} />;
}

export function ActionButton({
  variant,
  size,
  className,
  type = "button",
  ...props
}: React.ComponentProps<"button"> & Common) {
  return <button type={type} className={actionClass(variant, size, className)} {...props} />;
}
