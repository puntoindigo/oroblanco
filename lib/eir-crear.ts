import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import type { CamposEIR, ResultadoOCR } from "./eir";
import { marcarEirRecibido } from "./tracking";
import { vincularEmpleado, vincularVehiculo, vincularViaje } from "./vinculos";

/** Crea el EIR leído por OCR (sin revisar). Compartido por /api/eir/ocr y la subida de Documentos. */
export async function crearEir(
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

/**
 * Carga de admin sin revisar: liga el EIR al viaje elegido o al activo con ese contenedor/patente,
 * lo crea y pasa el viaje a EIR_RECIBIDO.
 */
export async function crearEirAdmin(
  ocr: ResultadoOCR | null,
  archivoUrl: string | null,
  viajeElegido?: string | null
) {
  const c = ocr?.campos ?? null;
  let viajeId: string | null = null;
  let vinculo: "elegido" | "contenedor" | "patente" | null = null;
  if (viajeElegido && (await prisma.viaje.findUnique({ where: { id: viajeElegido }, select: { id: true } }))) {
    viajeId = viajeElegido;
    vinculo = "elegido";
  } else if (c) {
    const v = await vincularViaje(c.contenedorNum, c.camionPatente, c.fecha ? new Date(c.fecha) : new Date());
    viajeId = v.viajeId;
    vinculo = v.via;
  }
  const ocrRaw = ocr ? { text: ocr.raw, proveedor: ocr.proveedor ?? null, modelo: ocr.modelo ?? null } : null;
  const eir = await crearEir(c, ocr, ocrRaw, archivoUrl, { origen: "admin", viajeId, contenedorFallback: null });
  if (viajeId) await marcarEirRecibido(viajeId);
  return { eir, vinculo };
}
