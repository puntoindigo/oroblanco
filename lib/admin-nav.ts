// Estructura de navegación del admin (/admin/*). Fuente única para sidebar, barra inferior móvil,
// breadcrumb, atajos de teclado (lib/hooks/useAdminKeyboard.ts) y su ayuda (AdminKeyboardHelp.tsx).
// Cuatro secciones: Viajes, Flota, Plata y Papeles. Cada sección tiene una página principal (`home`)
// a la que lleva la barra inferior del celular; el resto de sus páginas se ven como pestañas arriba.
// Un ítem con `key` tiene atajo de teclado (una letra); vacío = sin atajo.
import type { LucideIcon } from "lucide-react";
import {
  AlarmClock,
  Banknote,
  Car,
  ClipboardList,
  Contact,
  CreditCard,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  House,
  Landmark,
  MessageCircleQuestion,
  Mic,
  PackageCheck,
  PiggyBank,
  Plug,
  Receipt,
  Route,
  Scale,
  ShieldCheck,
  Smartphone,
  Truck,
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

export type NavSection = {
  id: "viajes" | "flota" | "plata" | "papeles";
  label: string;
  icon: LucideIcon;
  /** Página a la que lleva tocar la sección en la barra inferior. */
  home: string;
  items: NavItem[];
};

/** Nuevo viaje por voz: botón central de la barra inferior y botón grande del Inicio. */
export const NUEVO_VIAJE_HREF = "/admin/viajes/rapido";

/** Asistente de consulta: chip del Inicio y entrada de Plata. */
export const PREGUNTAR_HREF = "/admin/preguntar";

export const INICIO_ITEM: NavItem = { href: "/admin", label: "Inicio", icon: House, key: "H" };

export const ADMIN_NAV: NavSection[] = [
  {
    id: "viajes",
    label: "Viajes",
    icon: Route,
    home: "/admin/viajes",
    items: [
      { href: "/admin/viajes", label: "Viajes", icon: Route, key: "V" },
      // La pantalla de viaje por voz la construye el stream "voz".
      { href: NUEVO_VIAJE_HREF, label: "Nuevo viaje por voz", icon: Mic, key: "T" },
      { href: "/admin/presupuestos", label: "Presupuestos", icon: FileText, key: "R" },
      { href: "/admin/eirs", label: "EIRs", icon: PackageCheck, key: "I" },
      { href: "/admin/pesadas", label: "Pesadas", icon: Scale, key: "W" },
      { href: "/admin/operaciones", label: "Tablero", icon: ClipboardList, key: "O" },
    ],
  },
  {
    id: "flota",
    label: "Flota",
    icon: Truck,
    home: "/admin/vehiculos",
    items: [
      { href: "/admin/vehiculos", label: "Vehículos", icon: Car, key: "Q" },
      { href: "/admin/empleados", label: "Choferes", icon: Users, key: "E" },
      { href: "/admin/vencimientos", label: "Vencimientos", icon: AlarmClock, key: "A" },
      // La página de seguros la construye el stream "seguros".
      { href: "/admin/flota/seguros", label: "Seguros", icon: ShieldCheck, key: "S" },
      { href: "/admin/mantenimiento", label: "Mantenimiento", icon: Wrench, key: "M" },
      // Celulares de los camiones (stream "dispositivos").
      { href: "/admin/flota/celulares", label: "Celulares", icon: Smartphone, key: "" },
    ],
  },
  {
    id: "plata",
    label: "Plata",
    icon: Banknote,
    home: "/admin/plata",
    items: [
      { href: "/admin/plata", label: "Resumen", icon: PiggyBank, key: "" },
      // La página "Por facturar" la construye el stream "facturar".
      { href: "/admin/facturar", label: "Por facturar", icon: Receipt, key: "B" },
      { href: "/admin/facturas", label: "Facturas", icon: FileText, key: "F" },
      { href: "/admin/cuenta-corriente", label: "Cuenta corriente", icon: Landmark, key: "" },
      { href: "/admin/pagos", label: "Pagos / Cheques", icon: CreditCard, key: "P" },
      { href: "/admin/gastos", label: "Gastos", icon: Wallet, key: "G" },
      { href: "/admin/liquidaciones", label: "Liquidaciones", icon: FileSpreadsheet, key: "L" },
      { href: "/admin/clientes", label: "Clientes", icon: Contact, key: "C" },
      { href: "/admin/reportes", label: "Reportes", icon: FileBarChart, key: "" },
      // Asistente de consulta (solo lectura): "¿cuánto facturé?", "¿quién me debe?".
      { href: PREGUNTAR_HREF, label: "Preguntar", icon: MessageCircleQuestion, key: "K" },
    ],
  },
  {
    id: "papeles",
    label: "Papeles",
    icon: FolderOpen,
    home: "/admin/documentos",
    items: [
      { href: "/admin/documentos", label: "Documentos", icon: FolderOpen, key: "D" },
      { href: "/admin/integraciones", label: "Integraciones", icon: Plug, key: "" },
      { href: "/admin/usuarios", label: "Usuarios", icon: UserCog, key: "U" },
    ],
  },
];

export const ADMIN_NAV_ITEMS: NavItem[] = ADMIN_NAV.flatMap((s) => s.items);

/** Atajos de teclado letra → ruta (minúscula), derivados del menú para que nunca se desincronicen. */
export const NAV_SHORTCUTS: Record<string, string> = Object.fromEntries(
  [INICIO_ITEM, ...ADMIN_NAV_ITEMS].filter((i) => i.key).map((i) => [i.key.toLowerCase(), i.href])
);

function matches(href: string, pathname: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(href + "/");
}

/**
 * Sección e ítem de menú que corresponden a una ruta. Gana el ítem más específico
 * (p. ej. /admin/viajes/rapido es "Nuevo viaje por voz", no "Viajes").
 */
export function navForPath(pathname: string): { section: NavSection; item: NavItem } | null {
  let best: { section: NavSection; item: NavItem } | null = null;
  for (const section of ADMIN_NAV) {
    for (const item of section.items) {
      if (matches(item.href, pathname) && (!best || item.href.length > best.item.href.length)) best = { section, item };
    }
  }
  return best;
}

/** ¿El ítem `href` es el activo para esta ruta? (solo el más específico queda marcado). */
export function isNavActive(href: string, pathname: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return navForPath(pathname)?.item.href === href;
}
