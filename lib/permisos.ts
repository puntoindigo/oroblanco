// Permisos del admin. Hoy todo admin (allowlist ADMIN_ALLOWED_EMAILS + AdminUser) ve todo.
//
// "Plata" = montos agregados y de facturación: /admin/plata, facturar, facturas, cuenta corriente, pagos,
// gastos, liquidaciones, reportes y las herramientas de montos del asistente (/api/consulta). Fuera de Plata no
// se muestran totales en $ (el inicio muestra solo cantidades); el precio de un viaje en su detalle sí, pero
// también pasa por acá.
//
// Punto de extensión para roles: cuando haya cuentas sin acceso a la plata, agregar un campo en AdminUser
// (p. ej. `rol String @default("admin")` o `verPlata Boolean @default(true)`), cargarlo en getSession()
// (lib/session.ts) dentro del payload, y decidir acá. Todo el resto ya consulta solo esta función.
import { redirect } from "next/navigation";
import type { PiSessionPayload } from "./pi-session";
import { requireSession } from "./require-session";

/** Aviso del inicio cuando se redirige por falta de permiso (/admin?aviso=sin-plata). */
export const AVISO_SIN_PLATA = "sin-plata";

/** ¿Esta sesión puede ver montos (sección Plata)? */
export function puedeVerPlata(session: PiSessionPayload | null | undefined): boolean {
  if (!session) return false;
  // Hoy: todo admin con sesión válida. Acá va el chequeo de rol cuando exista.
  return true;
}

/** Exige sesión Y acceso a Plata en un server component/layout; si no, al inicio con aviso. */
export async function requirePlata(): Promise<PiSessionPayload> {
  const session = await requireSession();
  if (!puedeVerPlata(session)) redirect(`/admin?aviso=${AVISO_SIN_PLATA}`);
  return session;
}
