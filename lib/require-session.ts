import { redirect } from "next/navigation";
import type { PiSessionPayload } from "./pi-session";
import { getSession } from "./session";

/**
 * Exige sesión de admin en un server component. Defensa en profundidad: el layout de /admin ya
 * redirige, pero layouts y páginas se renderizan en paralelo y la página no debe leer la base sin
 * haber verificado la sesión ella misma. Llamarla al principio de cada page que lea datos.
 */
export async function requireSession(): Promise<PiSessionPayload> {
  const session = await getSession();
  if (!session) redirect("/admin/login");
  return session;
}
