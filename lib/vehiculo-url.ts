/** URL de la ficha de un vehículo: por patente (/admin/vehiculos/AA269KT), no por id interno. */
export function hrefVehiculo(patente: string): string {
  return `/admin/vehiculos/${encodeURIComponent(patente.toUpperCase().replace(/\s/g, ""))}`;
}
