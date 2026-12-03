// CBU / CVU y alias bancario (Argentina). Puro: sirve en cliente y servidor.

/** Solo dígitos; null si queda vacío. */
export function normalizarCbu(v: unknown): string | null {
  const d = String(v ?? "").replace(/\D/g, "");
  return d || null;
}

/** Dígitos verificadores del CBU/CVU (bloque de 8 + bloque de 14). */
export function cbuDigitosOk(cbu: string): boolean {
  if (!/^\d{22}$/.test(cbu)) return false;
  const dv = (bloque: string, pesos: number[]) => {
    const s = pesos.reduce((acc, p, i) => acc + p * Number(bloque[i]), 0);
    return (10 - (s % 10)) % 10;
  };
  return (
    dv(cbu.slice(0, 7), [7, 1, 3, 9, 7, 1, 3]) === Number(cbu[7]) &&
    dv(cbu.slice(8, 21), [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]) === Number(cbu[21])
  );
}

/** Alias en minúsculas, sin espacios; null si queda vacío. */
export function normalizarAlias(v: unknown): string | null {
  const a = String(v ?? "").trim().toLowerCase().replace(/\s+/g, "");
  return a || null;
}

/** Formato de alias de BCRA: 6 a 20 caracteres, letras, números, punto o guion. */
export function aliasValido(a: string): boolean {
  return /^[a-z0-9.-]{6,20}$/.test(a);
}

/** Valida y normaliza lo que llega del formulario; `error` si algo no tiene forma de CBU/alias. */
export function datosCobro(body: { cbu?: unknown; alias?: unknown }): { data: { cbu?: string | null; alias?: string | null }; error?: string } {
  const data: { cbu?: string | null; alias?: string | null } = {};
  if (body.cbu !== undefined) {
    const c = normalizarCbu(body.cbu);
    if (c && !cbuDigitosOk(c)) return { data, error: "El CBU/CVU no es válido: tiene que tener 22 dígitos y sus dígitos verificadores no coinciden" };
    data.cbu = c;
  }
  if (body.alias !== undefined) {
    const a = normalizarAlias(body.alias);
    if (a && !aliasValido(a)) return { data, error: "El alias tiene que tener entre 6 y 20 caracteres: letras, números, punto o guion" };
    data.alias = a;
  }
  return { data };
}
