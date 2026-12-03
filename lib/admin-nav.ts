// Estructura de navegación del admin (/admin/*). Fuente única para sidebar, header móvil y breadcrumb.
// Los atajos (`key`) tienen que coincidir con SECTION_KEYS de lib/hooks/useAdminKeyboard.ts y con la
// ayuda de components/admin/AdminKeyboardHelp.tsx. Una entrada sin `key` no tiene atajo.
import type { LucideIcon } from "lucide-react";
import {
  FileBarChart,
  FileText,
  AlarmClock,
  Car,
  ClipboardList,
  Contact,
  CreditCard,
  FileSpreadsheet,
  FolderOpen,
  Landmark,
  LayoutDashboard,
  PackageCheck,
  Plug,
  Receipt,
  Route,
  Scale,
  UserCog,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Atajo de teclado (una letra). Vacío = sin atajo. */
  key: string;
};

export type NavSection = { id: string; label: string; items: NavItem[] };

export const ADMIN_NAV: NavSection[] = [
  {
    id: "operacion",
    label: "Operación",
    items: [
      { href: "/admin", label: "Inicio", icon: LayoutDashboard, key: "H" },
      { href: "/admin/operaciones", label: "Operaciones", icon: ClipboardList, key: "O" },
      { href: "/admin/presupuestos", label: "Presupuestos", icon: FileText, key: "R" },
      { href: "/admin/viajes", label: "Viajes", icon: Route, key: "V" },
      { href: "/admin/eirs", label: "EIRs", icon: PackageCheck, key: "I" },
      { href: "/admin/pesadas", label: "Pesadas", icon: Scale, key: "W" },
    ],
  },
  {
    id: "flota",
    label: "Flota y personal",
    items: [
      { href: "/admin/vehiculos", label: "Vehículos", icon: Car, key: "Q" },
      { href: "/admin/empleados", label: "Empleados", icon: Users, key: "E" },
      { href: "/admin/documentos", label: "Documentos", icon: FolderOpen, key: "D" },
      { href: "/admin/vencimientos", label: "Vencimientos", icon: AlarmClock, key: "A" },
      // Mantenimiento de la flota: la página (app/admin/mantenimiento) la construye otro trabajo en paralelo.
      { href: "/admin/mantenimiento", label: "Mantenimiento", icon: Wrench, key: "M" },
    ],
  },
  {
    id: "administracion",
    label: "Administración",
    items: [
      { href: "/admin/clientes", label: "Clientes", icon: Contact, key: "C" },
      // Cuenta corriente por cliente: la página (app/admin/cuenta-corriente) la construye otro
      // trabajo en paralelo. Es solo un link, así que no rompe el build si todavía no existe.
      // Sin atajo de teclado por ahora; si se le asigna uno, agregarlo también a SECTION_KEYS y a la ayuda.
      { href: "/admin/cuenta-corriente", label: "Cuenta corriente", icon: Landmark, key: "" },
      { href: "/admin/facturas", label: "Facturas", icon: Receipt, key: "F" },
      { href: "/admin/pagos", label: "Pagos / Cheques", icon: CreditCard, key: "P" },
      { href: "/admin/gastos", label: "Gastos", icon: Wallet, key: "G" },
      // Liquidaciones: la página (app/admin/liquidaciones) la construye otro trabajo en paralelo.
      { href: "/admin/liquidaciones", label: "Liquidaciones", icon: FileSpreadsheet, key: "L" },
      { href: "/admin/reportes", label: "Reportes", icon: FileBarChart, key: "" },
    ],
  },
  {
    id: "configuracion",
    label: "Configuración",
    items: [
      { href: "/admin/integraciones", label: "Integraciones", icon: Plug, key: "" },
      { href: "/admin/usuarios", label: "Usuarios", icon: UserCog, key: "U" },
    ],
  },
];

export const ADMIN_NAV_ITEMS: NavItem[] = ADMIN_NAV.flatMap((s) => s.items);

export function isNavActive(href: string, pathname: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(href + "/");
}

/** Sección e ítem de menú que corresponden a una ruta. */
export function navForPath(pathname: string): { section: NavSection; item: NavItem } | null {
  for (const section of ADMIN_NAV) {
    for (const item of section.items) {
      if (isNavActive(item.href, pathname)) return { section, item };
    }
  }
  return null;
}
