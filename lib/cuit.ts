// CUIT/CUIL: normalización, dígito verificador y formato. Lógica pura (cliente y server).
// Se testea con `npx tsx scripts/test-cuit.mts`.

const PESOS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const PREFIJOS = ["20", "23", "24", "25", "26", "27", "30", "33", "34"];

/** Solo los dígitos. */
export function digitosCuit(c: string | number | null | undefined): string {
  return String(c ?? "").replace(/\D/g, "");
}

/** Dígito verificador para los 10 primeros dígitos, o null si no tiene uno válido (resto 1 sin prefijo 23/33). */
export function digitoVerificadorCuit(base10: string): number | null {
  if (!/^\d{10}$/.test(base10)) return null;
  const suma = PESOS.reduce((s, p, i) => s + p * Number(base10[i]), 0);
  const resto = 11 - (suma % 11);
  if (resto === 11) return 0;
  if (resto === 10) return null; // AFIP reasigna el prefijo (23/33) para evitarlo
  return resto;
}

export type ValidacionCuit = { ok: true; cuit: string } | { ok: false; error: string };

/** Valida largo, prefijo y dígito verificador. Acepta "30-71818840-3", "30 71818840 3", etc. */
export function validarCuitDv(c: string | number | null | undefined): ValidacionCuit {
  const d = digitosCuit(c);
  if (d.length !== 11) return { ok: false, error: "El CUIT debe tener 11 dígitos" };
  if (!PREFIJOS.includes(d.slice(0, 2))) return { ok: false, error: "El CUIT tiene un prefijo inválido" };
  if (digitoVerificadorCuit(d.slice(0, 10)) !== Number(d[10])) return { ok: false, error: "El CUIT no es válido (dígito verificador)" };
  return { ok: true, cuit: d };
}

export const esCuitValido = (c: string | number | null | undefined) => validarCuitDv(c).ok;

/** "30718188403" → "30-71818840-3" (si no tiene 11 dígitos devuelve los dígitos). */
export function formatearCuit(c: string | number | null | undefined): string {
  const d = digitosCuit(c);
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : d;
}
