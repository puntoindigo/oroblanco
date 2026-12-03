import * as React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Tarjeta de KPI. Con `href` es un link. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  href,
  tone = "default",
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  href?: string;
  tone?: "default" | "dark" | "positive" | "negative";
  className?: string;
}) {
  const dark = tone === "dark";
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className={cn("text-[11px] font-semibold uppercase tracking-wider", dark ? "text-oro" : "text-acero")}>{label}</span>
        {Icon && (
          <span className={cn("flex size-8 items-center justify-center rounded-lg", dark ? "bg-white/10 text-oro" : "bg-oro/12 text-[#9C7F2E]")}>
            <Icon className="size-4" aria-hidden />
          </span>
        )}
      </div>
      <div
        className={cn(
          "mt-2 font-heading text-2xl font-bold tabular-nums tracking-tight sm:text-[1.65rem]",
          dark ? "text-white" : tone === "positive" ? "text-green-700" : tone === "negative" ? "text-red-600" : "text-navy"
        )}
      >
        {value}
      </div>
      {hint && <div className={cn("mt-1 text-xs", dark ? "text-white/60" : "text-acero")}>{hint}</div>}
    </>
  );
  const cls = cn(
    "block rounded-xl border p-4 sm:p-5 transition-shadow",
    dark ? "border-navy bg-navy" : "border-navy/8 bg-white",
    href && "hover:shadow-md",
    className
  );
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
