import { prisma } from "./prisma";
import { elegirTarifa } from "./tarifas-calculo";

export {
  normalizarTexto,
  normalizarContenedor,
  elegirTarifa,
  puntajeTarifa,
} from "./tarifas-calculo";

/** Tarifas activas candidatas (las vigencias se filtran en elegirTarifa). */
export async function tarifasActivas() {
  return prisma.tarifa.findMany({ where: { activo: true }, orderBy: { vigenteDesde: "desc" } });
}

/**
 * Precio sugerido para un presupuesto según el tarifario: la tarifa vigente a `fecha` más específica
 * (contenedor y carga exactos primero, comodines después). Normaliza texto (minúsculas, sin acentos).
 */
export async function tarifaSugerida(
  origen: string,
  destino: string,
  tipoContenedor: string | null | undefined,
  tipoCarga: string | null | undefined,
  fecha: Date = new Date()
) {
  const tarifas = await tarifasActivas();
  return elegirTarifa(tarifas, { origen, destino, tipoContenedor, tipoCarga, fecha });
}
