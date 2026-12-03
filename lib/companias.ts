// Comparación de nombres de compañías de seguro (puro: cliente y servidor).

const norm = (s: string | null | undefined) =>
  (s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Palabras que no distinguen una compañía de otra ("seguros", "s.a.", "coop"…). */
const RELLENO = new Set(["seguros", "seguro", "compania", "cia", "de", "sa", "sau", "s", "a", "u", "coop", "cooperativa", "ltda", "limitada"]);

/** Clave de compañía: ignora mayúsculas, acentos, puntos y palabras genéricas. */
export function claveCompania(s: string | null | undefined): string {
  const t = norm(s).split(" ").filter((w) => w && !RELLENO.has(w));
  return t.join(" ") || norm(s);
}

/** ¿Son la misma compañía aunque estén escritas distinto ("Federación Patronal Seguros S.A." = "federacion patronal")? */
export function mismaCompania(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = claveCompania(a);
  const kb = claveCompania(b);
  if (!ka || !kb) return true; // si falta uno no hay contradicción
  return ka === kb || ka.includes(kb) || kb.includes(ka);
}
