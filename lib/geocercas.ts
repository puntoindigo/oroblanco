// Geocercas para detectar automáticamente cuándo el camión está en la terminal.
// Funciones puras (sin DB ni red): se usan en /api/gps/ping y en el mapa del admin.

export type LatLng = { lat: number; lng: number };

export type Geocerca = {
  id: string;
  nombre: string;
  /** Polígono cerrado implícitamente (el último punto se une con el primero). */
  poligono: LatLng[];
  /** Margen extra alrededor del polígono, en metros (error del GPS en el borde). */
  toleranciaM: number;
};

/**
 * Terminal Puerto Rosario (TPR), Av. Belgrano 2015, Rosario — km 416/417 del Paraná,
 * ~65 ha con 1.600 m de muelle sobre la costa.
 * Referencia: centro publicado -32.96495, -60.61923 (PredictWind, ficha "Terminal Puerto Rosario S.A").
 *
 * TODO afinar: el polígono es CONSERVADOR (≈2,2 km de costa norte-sur × ≈1,4 km hacia la ciudad)
 * armado alrededor de ese centro, no relevado sobre el plano real ni sobre el acceso de camiones.
 * Conviene ajustarlo con puntos reales (p. ej. pings de un camión en el portón y en playa de
 * contenedores) para no marcar EN_TPR a quien pasa por Av. Belgrano.
 */
export const TPR: Geocerca = {
  id: "tpr",
  nombre: "Terminal Puerto Rosario",
  poligono: [
    { lat: -32.9545, lng: -60.6275 }, // NO (lado ciudad)
    { lat: -32.9545, lng: -60.6125 }, // NE (lado río)
    { lat: -32.9755, lng: -60.6125 }, // SE (lado río)
    { lat: -32.9755, lng: -60.6275 }, // SO (lado ciudad)
  ],
  toleranciaM: 100,
};

export const GEOCERCAS: Geocerca[] = [TPR];

/** Ray casting: true si el punto está dentro del polígono (borde incluido de forma aproximada). */
export function puntoEnPoligono(p: LatLng, poligono: LatLng[]): boolean {
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[i];
    const b = poligono[j];
    const cruza = a.lat > p.lat !== b.lat > p.lat;
    if (cruza && p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) dentro = !dentro;
  }
  return dentro;
}

const R_TIERRA = 6_371_000;

/** Proyección equirectangular local a metros (precisión de sobra para distancias < 10 km). */
function aMetros(p: LatLng, ref: LatLng): { x: number; y: number } {
  const rad = Math.PI / 180;
  return {
    x: (p.lng - ref.lng) * rad * R_TIERRA * Math.cos(ref.lat * rad),
    y: (p.lat - ref.lat) * rad * R_TIERRA,
  };
}

/** Distancia en metros del punto al borde del polígono (0 si coincide con el borde). */
export function distanciaAlBordeM(p: LatLng, poligono: LatLng[]): number {
  let min = Infinity;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = aMetros(poligono[j], p);
    const b = aMetros(poligono[i], p);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / len2));
    const cx = a.x + t * dx;
    const cy = a.y + t * dy;
    min = Math.min(min, Math.hypot(cx, cy));
  }
  return min;
}

/** Dentro del polígono o a menos de `toleranciaM` de su borde. */
export function dentroDeGeocerca(p: LatLng, g: Geocerca): boolean {
  if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return false;
  return puntoEnPoligono(p, g.poligono) || distanciaAlBordeM(p, g.poligono) <= g.toleranciaM;
}

/** Precisión (accuracy, m) por debajo de la cual un solo ping alcanza para confirmar la llegada. */
export const PRECISION_CONFIABLE_M = 150;
