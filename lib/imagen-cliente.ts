// Helpers de navegador: achica fotos del celular antes de subirlas (límite de body de Vercel 4.5 MB).

/** Redimensiona a máx `maxLado` px y re-encodea a JPEG. Si algo falla devuelve el archivo original. */
export async function achicarFoto(file: File, maxLado = 2000, calidad = 0.85): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const escala = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * escala);
    const h = Math.round(bmp.height * escala);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", calidad));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Formatea una fecha en hora de Argentina. */
export function fechaAR(d: Date | string | null | undefined, conHora = true): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(conHora && { hour: "2-digit", minute: "2-digit" }),
  });
}

/** ISO → "YYYY-MM-DDTHH:mm" en hora Argentina (para <input type="datetime-local">). */
export function isoALocalAR(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() - 3 * 3600_000);
  return d.toISOString().slice(0, 16);
}
