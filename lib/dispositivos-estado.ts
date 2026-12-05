// Estado y textos de los celulares de la flota, sin dependencias de Node (se usan también en el cliente).

export type EstadoAlta = "pendiente" | "vencido" | "activo" | "baja" | "sin_codigo";

/** Estado del alta de un celular, para el listado del admin y para decidir si un código se puede canjear. */
export function estadoAlta(
  d: { activo: boolean; tokenHash: string | null; altaCodigoHash: string | null; altaVence: Date | null },
  ahora: Date
): EstadoAlta {
  if (!d.activo) return "baja";
  if (d.tokenHash) return "activo";
  if (d.altaCodigoHash && d.altaVence && d.altaVence.getTime() > ahora.getTime()) return "pendiente";
  return d.altaCodigoHash ? "vencido" : "sin_codigo";
}

/** "recién", "hace 3 min", "hace 2 h", "hace 4 d". */
export function haceCorto(d: Date | null, ahora: number): string {
  if (!d) return "nunca";
  const s = Math.max(0, Math.round((ahora - d.getTime()) / 1000));
  if (s < 60) return "recién";
  const m = Math.floor(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

/** De dos señales (viaje y celular) la más reciente. */
export function senalMasReciente<T extends { at: Date | null }>(a: T, b: T | null | undefined): T {
  if (!b?.at) return a;
  if (!a.at) return b;
  return b.at.getTime() > a.at.getTime() ? b : a;
}
