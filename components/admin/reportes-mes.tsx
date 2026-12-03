import { ChevronLeft, ChevronRight } from "lucide-react";
import { ActionLink, actionClass } from "@/components/ui/action";
import { controlCls } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { mesAnterior, mesSiguiente, type Mes } from "@/lib/reportes-calculo";

/** Selector de mes de los reportes: ‹ anterior · [mes] Ver · siguiente ›. Es un form GET, sin JS. */
export default function ReportesMes({ mes, ruta }: { mes: Mes; ruta: string }) {
  const ant = mesAnterior(mes);
  const sig = mesSiguiente(mes);
  return (
    <form method="get" action={ruta} className="flex flex-wrap items-center gap-2 print:hidden">
      <ActionLink href={`${ruta}?mes=${ant.clave}`} variant="secondary" aria-label={`Mes anterior (${ant.clave})`}>
        <ChevronLeft aria-hidden />
      </ActionLink>
      <label className="sr-only" htmlFor="reporte-mes">Mes</label>
      <input id="reporte-mes" type="month" name="mes" defaultValue={mes.clave} min="2000-01" max="2100-12" required className={cn(controlCls, "h-8 w-40 text-sm")} />
      <button type="submit" className={actionClass("dark", "sm")}>Ver</button>
      <ActionLink href={`${ruta}?mes=${sig.clave}`} variant="secondary" aria-label={`Mes siguiente (${sig.clave})`}>
        <ChevronRight aria-hidden />
      </ActionLink>
    </form>
  );
}
