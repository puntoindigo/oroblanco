import { requirePlata } from "@/lib/permisos";

// Sección Plata: solo para quien puede ver montos (lib/permisos.ts). Sin acceso → inicio con aviso.
export default async function PlataLayout({ children }: { children: React.ReactNode }) {
  await requirePlata();
  return children;
}
