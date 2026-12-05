// Cache del resumen de seguros que muestra el inicio (recorre vehículos, choferes y documentos: no hace
// falta recalcularlo en cada visita). Se invalida con invalidarSeguros() desde las rutas que crean, editan
// o borran documentos, vehículos, empleados y pagos de seguro. API de Next 16: unstable_cache +
// revalidateTag(tag, profile) (la forma de un solo argumento está deprecada).
import { revalidateTag, unstable_cache } from "next/cache";
import { resumenSeguros } from "./seguros";

export const TAG_SEGUROS = "seguros";

/** resumenSeguros() cacheado 10 minutos (o hasta invalidarSeguros()). */
export const resumenSegurosCacheado = unstable_cache(() => resumenSeguros(), ["resumen-seguros"], {
  revalidate: 600,
  tags: [TAG_SEGUROS],
});

/** Marca el resumen como viejo: la próxima visita al inicio lo recalcula (sin servir el anterior). */
export function invalidarSeguros(): void {
  revalidateTag(TAG_SEGUROS, { expire: 0 });
}
