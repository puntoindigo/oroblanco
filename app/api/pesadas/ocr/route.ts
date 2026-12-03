import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { leerFoto, subirFotoEIR } from "@/lib/eir";
import { crearPesadaDesdeOCR, ocrPesada } from "@/lib/pesada";
import { tokenDeHeader, viajePorToken, choferExcedioSubidas } from "@/lib/tracking";

export const maxDuration = 120;

/**
 * POST /api/pesadas/ocr — multipart con campo `foto`.
 * - Admin sin `guardar`: OCR + foto, devuelve los campos para revisar (crea POST /api/pesadas).
 * - Admin con `guardar=1` (lote): crea el ticket sin revisar; viaje elegido (`viajeId`) o auto.
 * - Chofer (`Authorization: Bearer <trackingToken>`): crea el ticket ligado a su viaje.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  const viajeChofer = session ? null : await viajePorToken(tokenDeHeader(req));
  if (!session && !viajeChofer) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (viajeChofer && (await choferExcedioSubidas(viajeChofer.id))) {
    return NextResponse.json({ error: "Demasiadas fotos en la última hora. Probá más tarde." }, { status: 429 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Se esperaba multipart/form-data" }, { status: 400 });
  }
  const foto = await leerFoto(form);
  if ("error" in foto) return NextResponse.json({ error: foto.error }, { status: 400 });

  const [archivoUrl, ocr] = await Promise.all([
    subirFotoEIR(foto.buffer, foto.type, "pesadas").catch((e) => {
      console.error("[pesadas/ocr] Blob:", e instanceof Error ? e.message : e);
      return null;
    }),
    ocrPesada(foto.buffer, foto.type).catch((e) => {
      console.error("[pesadas/ocr] OCR:", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);

  const guardar = viajeChofer || form.get("guardar") === "1";
  if (!guardar) {
    return NextResponse.json({
      campos: ocr?.campos ?? null,
      archivoUrl,
      ocrRaw: ocr ? { text: ocr.raw, proveedor: ocr.proveedor ?? null, modelo: ocr.modelo ?? null } : null,
      ocrOk: !!ocr?.campos,
    });
  }
  if (!archivoUrl && !ocr?.campos) {
    return NextResponse.json({ error: "No se pudo procesar la foto. Probá de nuevo." }, { status: 502 });
  }

  let viajeIdFijo: string | null = viajeChofer?.id ?? null;
  if (!viajeIdFijo) {
    const elegido = String(form.get("viajeId") ?? "").trim();
    if (elegido && (await prisma.viaje.findUnique({ where: { id: elegido }, select: { id: true } }))) viajeIdFijo = elegido;
  }
  const r = await crearPesadaDesdeOCR(ocr, archivoUrl, {
    origen: viajeChofer ? "chofer" : "admin",
    viajeIdFijo,
    contenedorFallback: viajeChofer?.contenedorNum ?? null,
  });
  return NextResponse.json({ ok: true, pesada: r.ticket, vinculo: r.via, ocrOk: r.ocrOk, duplicado: r.numeroDuplicado });
}
