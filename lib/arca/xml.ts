// Utilidades mínimas de XML para SOAP de ARCA (sin dependencias).

export function esc(v: string | number): string {
  return String(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function unesc(v: string): string {
  return v
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");
}

/** Contenido del primer <tag> (con o sin prefijo de namespace). */
export function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`));
  return m ? m[1].trim() : null;
}

/** Contenido de todos los <tag>. */
export function tags(xml: string, name: string): string[] {
  const re = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, "g");
  return [...xml.matchAll(re)].map((m) => m[1].trim());
}

export type MsgArca = { code: string; msg: string };

/** Lista de {Code, Msg} dentro de un contenedor (Errors/Err, Observaciones/Obs, Events/Evt). */
export function mensajes(xml: string | null, item: string): MsgArca[] {
  if (!xml) return [];
  return tags(xml, item).map((it) => ({ code: tag(it, "Code") ?? "", msg: unesc(tag(it, "Msg") ?? "") }));
}

/** Mensaje de un SOAP Fault, si lo hay. */
export function soapFault(xml: string): string | null {
  const f = tag(xml, "Fault");
  if (!f) return null;
  return unesc(tag(f, "faultstring") ?? tag(f, "faultcode") ?? "SOAP Fault");
}
