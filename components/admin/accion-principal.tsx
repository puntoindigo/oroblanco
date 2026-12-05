import { Plus } from "lucide-react";
import { ActionLink } from "@/components/ui/action";
import { cn } from "@/lib/utils";

/**
 * Acción principal de una pantalla de lista ("+ Viaje", "+ Gasto"…): botón oro, primero arriba a la derecha.
 * `soloDesktop` cuando en el celular ya la cubre la barra inferior (el botón central es "Nuevo viaje").
 */
export function AccionPrincipal({
  href,
  label,
  soloDesktop = false,
  className,
}: {
  href: string;
  label: string;
  soloDesktop?: boolean;
  className?: string;
}) {
  return (
    <ActionLink href={href} size="md" className={cn("order-last", soloDesktop && "hidden md:inline-flex", className)}>
      <Plus aria-hidden /> {label}
    </ActionLink>
  );
}
