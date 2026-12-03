import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { leerFoto, ocrEIR, subirFotoEIR } from "@/lib/eir";
import { marcarEirRecibido, tokenDeHeader, viajePorToken } from "@/lib/tracking";

export const maxDuration = 120;

/**
 * POST /api/eir/ocr — multipart con campo `foto`.
 * - Admin (cookie de sesión): sube la foto, corre OCR y devuelve los campos para revisar.
 *   No crea el EIR: eso lo hace POST /api/eir después de que el admin confirma.
 * - Chofer (`Authorization: Bearer <trackingToken>`): además crea el EIR ligado a su viaje
 *   (origen "chofer", revisado=false) y pasa el viaje a EIR_RECIBIDO.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  const viajeChofer = session ? null : await viajePorToken(tokenDeHeader(req));
  if (!session && !viajeChofer) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Se esperaba multipart/form-data" }, { status: 400 });
  }
  const foto = await leerFoto(form);
  if ("error" in foto) return NextResponse.json({ error: foto.error }, { status: 400 });

  const [archivoUrl, ocr] = await Promise.all([
    subirFotoEIR(foto.buffer, foto.type).catch((e) => {
      console.error("[eir/ocr] Blob:", e instanceof Error ? e.message : e);
      return null;
    }),
    ocrEIR(foto.buffer, foto.type).catch((e) => {
      console.error("[eir/ocr] OCR:", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);

  if (!viajeChofer) {
    return NextResponse.json({
      campos: ocr?.campos ?? null,
      archivoUrl,
      ocrRaw: ocr ? { text: ocr.raw, proveedor: ocr.proveedor, modelo: ocr.modelo } : null,
      ocrOk: !!ocr?.campos,
    });
  }

  // Chofer: si no hay foto guardada ni OCR, no hay nada que registrar.
  if (!archivoUrl && !ocr?.campos) {
    return NextResponse.json({ error: "No se pudo procesar la foto. Probá de nuevo." }, { status: 502 });
  }
  const c = ocr?.campos;
  // Si el número ya existe (foto repetida), no lo pisamos: queda sin número para que lo revise el admin.
  const numeroLibre = c?.numeroEIR
    ? !(await prisma.eIR.findUnique({ where: { numeroEIR: c.numeroEIR }, select: { id: true } }))
    : false;
  const eir = await prisma.eIR.create({
    data: {
      numeroEIR: numeroLibre ? c!.numeroEIR : null,
      fecha: c?.fecha ? new Date(c.fecha) : new Date(),
      movimiento: c?.movimiento ?? "OTRO",
      contenedorNum: c?.contenedorNum ?? viajeChofer.contenedorNum ?? null,
      tipoContenedor: c?.tipoContenedor ?? null,
      tara: c?.tara ?? null,
      mgw: c?.mgw ?? null,
      armador: c?.armador ?? null,
      buque: c?.buque ?? null,
      voyageNum: c?.voyageNum ?? null,
      booking: c?.booking ?? null,
      destino: c?.destino ?? null,
      mercaderia: c?.mercaderia ?? null,
      precintos: c?.precintos ?? null,
      observaciones: c?.observaciones ?? null,
      camionPatente: c?.camionPatente ?? null,
      choferNombre: c?.choferNombre ?? null,
      archivoUrl,
      ocrRaw: ocr ? { text: ocr.raw, proveedor: ocr.proveedor ?? null, modelo: ocr.modelo ?? null } : undefined,
      origen: "chofer",
      revisado: false,
      viajeId: viajeChofer.id,
    },
    select: { id: true, numeroEIR: true, contenedorNum: true, movimiento: true },
  });
  await marcarEirRecibido(viajeChofer.id);
  return NextResponse.json({ ok: true, eir, ocrOk: !!c });
}
