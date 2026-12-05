"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

// Filtros como chips (links): el filtro vive en la URL (?estado=…), así se puede compartir, volver atrás
// y recargar sin perderlo. Sirve en componentes de servidor y de cliente. En el celular la fila scrollea
// de costado y el chip activo se trae a la vista.

export type Chip = { value: string; label: string; count?: number };

type Params = Record<string, string | undefined>;

/** `ruta?…` con `params` + `key=value` (value vacío = se saca). Sin params vacíos. */
export function hrefCon(ruta: string, params: Params, key: string, value: string): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, [key]: value })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${ruta}?${s}` : ruta;
}

export function FiltroChips({
  ruta,
  params,
  param,
  chips,
  activo,
  label,
  tone = "oro",
  ocultarVacios = false,
  className,
}: {
  ruta: string;
  /** Los searchParams actuales (se conservan al cambiar este filtro). */
  params: Params;
  /** Nombre del searchParam que controla este grupo. */
  param: string;
  chips: Chip[];
  /** Valor activo ("" = el chip "Todos"). */
  activo: string;
  /** Nombre del grupo para lectores de pantalla. */
  label: string;
  tone?: "oro" | "navy";
  /** Oculta los chips con conteo 0 (salvo el activo y "Todos"). */
  ocultarVacios?: boolean;
  className?: string;
}) {
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!nav || !el || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollTo({ left: el.offsetLeft - nav.offsetLeft - 16, behavior: "smooth" });
  }, [activo]);
  const visibles = ocultarVacios ? chips.filter((c) => !c.value || c.value === activo || c.count !== 0) : chips;
  return (
    <nav
      ref={navRef}
      aria-label={label}
      className={cn("-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0", className)}
    >
      {visibles.map((c) => {
        const on = c.value === activo;
        return (
          <Link
            key={c.value || "todos"}
            href={hrefCon(ruta, params, param, c.value)}
            scroll={false}
            aria-current={on ? "true" : undefined}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors",
              on
                ? tone === "oro"
                  ? "bg-oro text-navy"
                  : "bg-navy text-white"
                : "border border-navy/10 bg-white text-acero hover:bg-blanco"
            )}
          >
            {c.label}
            {c.count != null && (
              <span
                className={cn(
                  "min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums",
                  on ? (tone === "oro" ? "bg-navy/10" : "bg-white/15") : "bg-navy/5"
                )}
              >
                {c.count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
