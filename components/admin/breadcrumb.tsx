"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, House } from "lucide-react";
import { navForPath } from "@/lib/admin-nav";

// Nombre en singular de cada sección, para "Editar viaje", "Nuevo cliente", etc.
const SINGULAR: Record<string, { s: string; f?: boolean }> = {
  viajes: { s: "viaje" },
  clientes: { s: "cliente" },
  empleados: { s: "empleado" },
  vehiculos: { s: "vehículo" },
  documentos: { s: "documento" },
  eirs: { s: "EIR" },
  pesadas: { s: "pesada", f: true },
  facturas: { s: "factura", f: true },
  gastos: { s: "gasto" },
  pagos: { s: "pago" },
};

// Subpáginas fijas de /admin/reportes (no son ids de entidad).
const REPORTES: Record<string, string> = { iva: "Libro IVA", resumen: "Resumen mensual" };

type Crumb = { label: string; href: string | null };

function buildCrumbs(segments: string[]): Crumb[] {
  // segments[0] === "admin"
  const crumbs: Crumb[] = [];
  const section = segments[1];
  // El ítem de menú más específico (p. ej. /admin/flota/seguros o /admin/viajes/rapido) es la raíz.
  const navItem = navForPath("/" + segments.join("/"))?.item;
  const base = navItem ? navItem.href.split("/").filter(Boolean).length : 2;
  const sectionHref = navItem?.href ?? `/admin/${section}`;
  crumbs.push({ label: navItem?.label ?? section, href: sectionHref });

  const sing = SINGULAR[section];
  for (let i = base; i < segments.length; i++) {
    const seg = segments[i];
    const href = "/" + segments.slice(0, i + 1).join("/");
    if (seg === "nuevo") {
      crumbs.push({ label: sing ? `${sing.f ? "Nueva" : "Nuevo"} ${sing.s}` : "Nuevo", href });
    } else if (seg === "importar") {
      crumbs.push({ label: "Importar", href });
    } else if (segments[i + 1] === "editar") {
      // /seccion/<id>/editar: el id no tiene página propia, se muestra un único "Editar X".
      crumbs.push({ label: sing ? `Editar ${sing.s}` : "Editar", href: href + "/editar" });
      i++;
    } else if (seg === "editar") {
      crumbs.push({ label: "Editar", href });
    } else if (section === "reportes" && REPORTES[seg]) {
      crumbs.push({ label: REPORTES[seg], href });
    } else {
      // Id de entidad con página de detalle.
      const label = section === "clientes" ? "Perfil" : sing ? `Detalle de ${sing.s}` : "Detalle";
      crumbs.push({ label: section === "viajes" ? "Editar viaje" : label, href });
    }
  }
  return crumbs;
}

export default function AdminBreadcrumb() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean); // ["admin", "viajes", "abc123"]

  if (segments[0] !== "admin" || segments.length <= 1) return null; // en /admin no hace falta
  // En el celular la sección y sus pestañas ya están arriba: el breadcrumb solo suma en las subpáginas.
  const soloEscritorio = navForPath(pathname)?.item.href === pathname;

  const group = navForPath(pathname)?.section.label;
  const crumbs = buildCrumbs(segments);

  return (
    <nav
      aria-label="Ruta de navegación"
      className={`mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 lg:px-8 ${soloEscritorio ? "hidden md:block" : ""}`}
    >
      <ol className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-acero">
        <li className="flex items-center">
          <Link href="/admin" className="flex items-center rounded p-0.5 transition-colors hover:text-navy-light" aria-label="Inicio">
            <House className="size-3.5" />
          </Link>
        </li>
        {group && (
          <li className="hidden items-center gap-1 sm:flex">
            <ChevronRight className="size-3 text-acero/40" aria-hidden />
            <span className="text-acero/70">{group}</span>
          </li>
        )}
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={i} className="flex min-w-0 items-center gap-1">
              <ChevronRight className="size-3 shrink-0 text-acero/40" aria-hidden />
              {last || !c.href ? (
                <span className="truncate font-medium text-navy" aria-current={last ? "page" : undefined}>
                  {c.label}
                </span>
              ) : (
                <Link href={c.href} className="truncate transition-colors hover:text-navy-light">
                  {c.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
