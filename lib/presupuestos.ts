import { prisma } from "./prisma";
import { digitosTel, ErrorValidacion, normalizarContenedor } from "./tarifas-calculo";

export type Cotizacion = {
  precio: number;
  precioConIva: boolean;
  tipoContenedor: string | null | undefined; // undefined = no tocar
};

/** Valida precio / IVA / contenedor de una cotización. Lanza ErrorValidacion. */
export function validarCotizacion(b: Record<string, unknown>): Cotizacion {
  const precio = typeof b.precio === "number" ? b.precio : parseFloat(String(b.precio ?? "").replace(",", "."));
  if (!Number.isFinite(precio) || precio <= 0 || precio > 1e9) throw new ErrorValidacion("Precio inválido");
  let tipoContenedor: string | null | undefined;
  if ("tipoContenedor" in b) {
    const c = typeof b.tipoContenedor === "string" ? b.tipoContenedor.trim() : "";
    if (c.length > 20) throw new ErrorValidacion("Tipo de contenedor inválido");
    tipoContenedor = c ? normalizarContenedor(c) : null;
  }
  return {
    precio: Math.round(precio * 100) / 100,
    precioConIva: b.precioConIva === true || b.precioConIva === "true",
    tipoContenedor,
  };
}

/** CUIT con solo dígitos (11) o null si viene vacío. Lanza si tiene otro largo. */
export function validarCuit(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" && typeof v !== "number") throw new ErrorValidacion("CUIT inválido");
  const d = String(v).replace(/\D/g, "");
  if (!d) return null;
  if (d.length !== 11) throw new ErrorValidacion("El CUIT debe tener 11 dígitos");
  return d;
}

/** Busca un Cliente por CUIT (prioridad) o por teléfono, comparando solo dígitos. */
export async function buscarClientePorCuitOTel(cuit: string | null, tel: string | null) {
  const telD = digitosTel(tel);
  if (!cuit && telD.length < 6) return null;
  const candidatos = await prisma.cliente.findMany({
    where: { OR: [...(cuit ? [{ cuit: { not: null } }] : []), ...(telD.length >= 6 ? [{ tel: { not: null } }] : [])] },
    select: { id: true, cuit: true, tel: true },
  });
  if (cuit) {
    const c = candidatos.find((x) => (x.cuit ?? "").replace(/\D/g, "") === cuit);
    if (c) return c;
  }
  if (telD.length >= 6) {
    // Compara los últimos 10 dígitos para que "+54 9 341…" y "341…" coincidan.
    const fin = telD.slice(-10);
    const c = candidatos.find((x) => {
      const d = digitosTel(x.tel);
      return d.length >= 6 && d.slice(-10) === fin;
    });
    if (c) return c;
  }
  return null;
}

/** Link wa.me para que el usuario abra SU WhatsApp (no envía nada). Asume Argentina si no trae país. */
export function linkWhatsApp(tel: string | null | undefined): string | null {
  let d = digitosTel(tel);
  if (d.length < 8) return null;
  if (d.startsWith("0")) d = d.slice(1);
  if (!d.startsWith("54")) d = `549${d}`;
  return `https://wa.me/${d}`;
}

/** Antigüedad legible: "hace 3 h", "hace 2 d". */
export function antiguedad(desde: Date, ahora = new Date()): string {
  const min = Math.max(0, Math.round((ahora.getTime() - desde.getTime()) / 60_000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}
