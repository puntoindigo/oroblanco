import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { leerFoto, ocrEIR, subirFotoEIR, type CamposEIR, type ResultadoOCR } from "@/lib/eir";
import { marcarEirRecibido, tokenDeHeader, viajePorToken, choferExcedioSubidas } from "@/lib/tracking";
import { vincularEmpleado, vincularVehiculo, vincularViaje } from "@/lib/vinculos";

export const maxDuration = 120;

/**
 * POST /api/eir/ocr — multipart con campo `foto`.
 * - Admin (cookie de sesión), sin `guardar`: sube la foto, corre OCR y devuelve los campos para
 *   revisar; el EIR lo crea después POST /api/eir.
 * - Admin con `guardar=1` (carga en lote): además crea el EIR sin revisar. Lo liga al `viajeId`
 *   del form si viene; si no, al viaje activo con ese número de contenedor (si hay uno solo).
 * - Chofer (`Authorization: Bearer <trackingToken>`): crea el EIR ligado a su viaje.
 * En los casos que crean, el viaje pasa a EIR_RECIBIDO.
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
    subirFotoEIR(foto.buffer, foto.type).catch((e) => {
      console.error("[eir/ocr] Blob:", e instanceof Error ? e.message : e);
      return null;
    }),
    ocrEIR(foto.buffer, foto.type).catch((e) => {
      console.error("[eir/ocr] OCR:", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);
  const ocrRaw = ocr ? { text: ocr.raw, proveedor: ocr.proveedor ?? null, modelo: ocr.modelo ?? null } : null;

  const guardar = viajeChofer || form.get("guardar") === "1";
  if (!guardar) {
    return NextResponse.json({ campos: ocr?.campos ?? null, archivoUrl, ocrRaw, ocrOk: !!ocr?.campos });
  }

  // Sin foto guardada ni datos leídos no hay nada que registrar.
  if (!archivoUrl && !ocr?.campos) {
    return NextResponse.json({ error: "No se pudo procesar la foto. Probá de nuevo." }, { status: 502 });
  }

  const c = ocr?.campos ?? null;
  let viajeId: string | null = viajeChofer?.id ?? null;
  let vinculo: "chofer" | "elegido" | "contenedor" | "patente" | null = viajeChofer ? "chofer" : null;
  if (!viajeId) {
    const elegido = String(form.get("viajeId") ?? "").trim();
    if (elegido && (await prisma.viaje.findUnique({ where: { id: elegido }, select: { id: true } }))) {
      viajeId = elegido;
      vinculo = "elegido";
    } else if (c) {
      const v = await vincularViaje(c.contenedorNum, c.camionPatente, c.fecha ? new Date(c.fecha) : new Date());
      viajeId = v.viajeId;
      vinculo = v.via;
    }
  }

  const eir = await crearEir(c, ocr, ocrRaw, archivoUrl, {
    origen: viajeChofer ? "chofer" : "admin",
    viajeId,
    contenedorFallback: viajeChofer?.contenedorNum ?? null,
  });
  if (viajeId) await marcarEirRecibido(viajeId);

  return NextResponse.json({ ok: true, eir, ocrOk: !!c, vinculo, duplicado: eir.numeroDuplicado });
}

async function crearEir(
  c: CamposEIR | null,
  ocr: ResultadoOCR | null,
  ocrRaw: Prisma.InputJsonObject | null,
  archivoUrl: string | null,
  opts: { origen: "admin" | "chofer"; viajeId: string | null; contenedorFallback: string | null }
) {
  // Si el número ya existe (foto repetida), no lo pisamos: queda sin número para revisar.
  const numeroDuplicado = c?.numeroEIR
    ? !!(await prisma.eIR.findUnique({ where: { numeroEIR: c.numeroEIR }, select: { id: true } }))
    : false;
  const [vehiculoId, empleadoId] = await Promise.all([
    vincularVehiculo(c?.camionPatente),
    vincularEmpleado(c?.choferNombre),
  ]);
  const eir = await prisma.eIR.create({
    data: {
      vehiculoId,
      empleadoId,
      numeroEIR: c?.numeroEIR && !numeroDuplicado ? c.numeroEIR : null,
      fecha: c?.fecha ? new Date(c.fecha) : new Date(),
      movimiento: c?.movimiento ?? "OTRO",
      contenedorNum: c?.contenedorNum ?? opts.contenedorFallback,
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
      ocrRaw: ocr && ocrRaw ? ocrRaw : undefined,
      origen: opts.origen,
      revisado: false,
      viajeId: opts.viajeId,
    },
    select: { id: true, numeroEIR: true, contenedorNum: true, movimiento: true, viajeId: true, vehiculoId: true, empleadoId: true },
  });
  return { ...eir, numeroDuplicado };
}
