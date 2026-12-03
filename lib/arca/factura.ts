// Reglas de negocio para facturar un viaje: tipo de comprobante, importes y fechas.

export const TIPOS = {
  A: { cod: 1, label: "FAC A" },
  B: { cod: 6, label: "FAC B" },
} as const;

/** Código RG 5616 de condición frente al IVA del receptor. */
export const CONDICION_IVA_RECEPTOR: Record<string, number> = {
  RI: 1,
  EXENTO: 4,
  CONSUMIDOR_FINAL: 5,
  MONOTRIBUTO: 6,
};

export const r2 = (n: number) => Math.round(n * 100) / 100;

/** Neto e IVA 21% a partir del precio del viaje (con o sin IVA incluido). */
export function calcularImportes(precio: number, precioConIva: boolean) {
  const neto = r2(precioConIva ? precio / 1.21 : precio);
  const iva = r2(neto * 0.21);
  return { neto, iva, total: r2(neto + iva) };
}

export function soloDigitos(s: string | null | undefined): string {
  return (s ?? "").replace(/\D/g, "");
}

/** Elige Factura A o B y el documento del receptor. */
export function elegirComprobante(condicionIva: string | null | undefined, cuitCliente: string | null | undefined) {
  const cuit = soloDigitos(cuitCliente);
  const condicion = condicionIva && CONDICION_IVA_RECEPTOR[condicionIva] ? condicionIva : "CONSUMIDOR_FINAL";
  const tipo = condicion === "RI" ? TIPOS.A : TIPOS.B;
  const conCuit = cuit.length === 11;
  return {
    tipo,
    condicion,
    condicionIvaReceptor: CONDICION_IVA_RECEPTOR[condicion],
    docTipo: conCuit ? 80 : 99,
    docNro: conCuit ? cuit : "0",
    error: tipo === TIPOS.A && !conCuit ? "Factura A requiere el CUIT del cliente (11 dígitos)." : null,
  };
}

/** yyyymmdd en hora Argentina. */
export function yyyymmdd(d: Date): string {
  return new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "");
}

export function deYyyymmdd(s: string | null | undefined): Date | null {
  const m = (s ?? "").match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
}
