// Scraper de escalas de buques de TPR Online (página pública, sin auth, sin Playwright).
// Grilla DevExpress `MainContent_grilla`. Columnas:
//   # | Viaje | ETA | ETS | Apertura Stacking | Cierre Stacking | Servicio | Vencimiento Forzoso | Estado
// Solo se lee la primera página (≈20 escalas: las recientes + las próximas). La paginación es por
// callback ASP.NET; si hiciera falta más alcance, resolverlo en Fase 2.
import { fechaArgentina } from "./eir";

export const TPR_URL = "https://es.tpr.com.ar/TPR.Online/Default.aspx";

export type EscalaTPR = {
  escala: number;
  nombre: string;
  viaje: string | null;
  servicio: string | null;
  eta: Date | null;
  ets: Date | null;
  aperturaStacking: Date | null;
  cierreStacking: Date | null;
  vencimientoForzoso: Date | null;
  estado: string;
};

function texto(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** "MSC RUTH F LP649R" → buque "MSC RUTH F", viaje "LP649R" (el voyage es el último token). */
export function separarBuqueViaje(s: string): { nombre: string; viaje: string | null } {
  const partes = s.trim().split(/\s+/);
  if (partes.length < 2) return { nombre: s.trim(), viaje: null };
  const ultimo = partes[partes.length - 1];
  if (!/\d/.test(ultimo)) return { nombre: s.trim(), viaje: null };
  return { nombre: partes.slice(0, -1).join(" "), viaje: ultimo };
}

export function parsearEscalasTPR(html: string): EscalaTPR[] {
  const filas = html.matchAll(/<tr[^>]*id="MainContent_grilla_DXDataRow\d+"[^>]*>([\s\S]*?)<\/tr>/g);
  const out: EscalaTPR[] = [];
  for (const f of filas) {
    const c = [...f[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => texto(m[1]));
    if (c.length < 9) continue;
    const escala = parseInt(c[0], 10);
    if (!Number.isInteger(escala) || !c[1]) continue;
    const { nombre, viaje } = separarBuqueViaje(c[1]);
    out.push({
      escala,
      nombre,
      viaje,
      eta: fechaArgentina(c[2]),
      ets: fechaArgentina(c[3]),
      aperturaStacking: fechaArgentina(c[4]),
      cierreStacking: fechaArgentina(c[5]),
      servicio: c[6] || null,
      vencimientoForzoso: fechaArgentina(c[7]),
      estado: c[8] || "Desconocido",
    });
  }
  return out;
}

export async function fetchEscalasTPR(): Promise<EscalaTPR[]> {
  const res = await fetch(TPR_URL, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; oroblanco-sync/1.0)", Accept: "text/html" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`TPR respondió ${res.status}`);
  const html = await res.text();
  const escalas = parsearEscalasTPR(html);
  if (escalas.length === 0) throw new Error("No se encontraron escalas: ¿cambió el HTML de TPR Online?");
  return escalas;
}
