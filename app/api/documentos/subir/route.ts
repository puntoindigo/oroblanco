import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { blobConfigurado, borrarArchivoBlob, ocrEIR, subirArchivoBlob, subirFotoEIR, tipoPorMagicBytes } from "@/lib/eir";
import { crearEirAdmin } from "@/lib/eir-crear";
import { crearPesadaDesdeOCR, ocrPesada } from "@/lib/pesada";
import { leerDocumento, nombreDocumento, textoBusqueda, TIPOS_DERIVADOS, TIPOS_VEHICULO_DOC, vincularLectura } from "@/lib/documento-ia";
import { parseFechaDoc } from "@/lib/vencimientos";
import { sincronizarCiaSeguro } from "@/lib/documento-vehiculo";
import { invalidarSeguros } from "@/lib/seguros-cache";

export const maxDuration = 120;

const MAX_ARCHIVO = 4 * 1024 * 1024; // límite de body de Vercel Functions: 4.5 MB
const MAX_PARA_IA = 3.2 * 1024 * 1024; // el gateway recibe base64 (+33 %) en JSON

/**
 * POST /api/documentos/subir — multipart con `archivo` (PDF/JPG/PNG ≤ 4 MB).
 * Sube al Blob privado, la IA lo clasifica y lo guarda directo: tipo, nombre, vencimiento, vínculo al
 * vehículo/empleado y texto de búsqueda. En documentos de un vehículo completa sus datos.
 * Si la IA no responde, se guarda igual como "Otro" con el nombre del archivo.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_ARCHIVO + 64 * 1024) {
    return NextResponse.json({ error: "El archivo supera 4 MB" }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const archivo = form?.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });
  if (archivo.size > MAX_ARCHIVO) return NextResponse.json({ error: "El archivo supera 4 MB" }, { status: 413 });
  const buf = Buffer.from(await archivo.arrayBuffer());
  const tipoArchivo = tipoPorMagicBytes(buf);
  if (!tipoArchivo) return NextResponse.json({ error: "Solo PDF, JPG o PNG" }, { status: 400 });
  if (!blobConfigurado()) return NextResponse.json({ error: "El almacenamiento de archivos no está configurado" }, { status: 503 });

  const [archivoUrl, r] = await Promise.all([
    subirArchivoBlob(buf, tipoArchivo, "documentos").catch((e) => {
      console.error("[documentos/subir] blob", e instanceof Error ? e.message : e);
      return null;
    }),
    buf.length <= MAX_PARA_IA
      ? leerDocumento(buf, tipoArchivo).catch((e) => {
          console.error("[documentos/subir] IA", e instanceof Error ? e.message : e);
          return null;
        })
      : Promise.resolve(null),
  ]);
  if (!archivoUrl) return NextResponse.json({ error: "No se pudo guardar el archivo" }, { status: 502 });

  const nombreArchivo = (archivo.name || "documento").replace(/\.[a-z0-9]{2,4}$/i, "").slice(0, 120);
  const l = r?.lectura ?? null;

  // Foto de un EIR o de un ticket de pesada: va a su sección con su propio OCR (mismo flujo que la carga en lote).
  if (l && TIPOS_DERIVADOS.has(l.tipo) && tipoArchivo !== "application/pdf") {
    const derivado = await derivar(l.tipo as "eir" | "pesada", buf, tipoArchivo);
    if (derivado) {
      await borrarArchivoBlob(archivoUrl, "documentos"); // la copia en documentos/ ya no hace falta
      return NextResponse.json(derivado, { status: 201 });
    }
  }

  const { vehiculoId, empleadoId } = l ? await vincularLectura(l) : { vehiculoId: null, empleadoId: null };
  const venc = l?.vencimiento ? parseFechaDoc(l.vencimiento) : null;
  const fecha = l?.fechaEmision ? parseFechaDoc(l.fechaEmision) : null;

  const doc = await prisma.$transaction(async (tx) => {
    // Documento de UN vehículo: se completan sus datos con lo leído (sin borrar lo que no vino).
    if (l && vehiculoId && TIPOS_VEHICULO_DOC.has(l.tipo)) {
      const data: Prisma.VehiculoUpdateInput = {};
      const v = l.vehiculo;
      if (v?.marca) data.marca = v.marca;
      if (v?.modelo) data.modelo = v.modelo;
      if (v?.anio) data.anio = v.anio;
      if (v?.motor) data.motor = v.motor;
      if (v?.chasis) data.chasis = v.chasis;
      if (Object.keys(data).length) await tx.vehiculo.update({ where: { id: vehiculoId }, data });
    }
    // Cupón con varias cuotas: una cuota (documento) más por cada vencimiento adicional, mismo archivo.
    if (l?.tipo === "cupon_seguro" && l.cuotas.length > 1) {
      const titulo = nombreDocumento(l, nombreArchivo);
      for (const [i, c] of l.cuotas.slice(1).entries()) {
        await tx.documento.create({
          data: {
            tipo: "cupon_seguro", nombre: `${titulo} — cuota ${c.numero ?? i + 2}`.slice(0, 200), archivoUrl, archivoTipo: tipoArchivo,
            vencimiento: new Date(`${c.vencimiento}T00:00:00Z`), monto: c.monto, emisor: l.emisor, numero: c.numero ?? l.numero,
            textoBusqueda: textoBusqueda(l), vehiculoId, empleadoId,
          },
        });
      }
    }
    const primera = l?.tipo === "cupon_seguro" && l.cuotas.length ? l.cuotas[0] : null;
    return tx.documento.create({
      data: {
        tipo: l && !TIPOS_DERIVADOS.has(l.tipo) ? l.tipo : "otro",
        nombre: l ? `${nombreDocumento(l, nombreArchivo)}${primera && l.cuotas.length > 1 ? ` — cuota ${primera.numero ?? 1}` : ""}`.slice(0, 200) : nombreArchivo,
        archivoUrl,
        archivoTipo: tipoArchivo,
        fecha: fecha instanceof Date ? fecha : null,
        vencimiento: primera ? new Date(`${primera.vencimiento}T00:00:00Z`) : venc instanceof Date ? venc : null,
        monto: primera ? primera.monto : l?.monto ?? null,
        emisor: l?.emisor ?? null,
        numero: l?.numero ?? null,
        textoBusqueda: l ? textoBusqueda(l) : null,
        vehiculoId,
        empleadoId,
      },
      include: {
        empleado: { select: { id: true, nombre: true, apellido: true } },
        vehiculo: { select: { id: true, patente: true, modelo: true } },
      },
    });
  });
  if (doc.tipo === "seguro_vehiculo") await sincronizarCiaSeguro(doc.vehiculoId);
  invalidarSeguros();

  const { archivoUrl: _u, ...publico } = doc;
  void _u;
  return NextResponse.json(
    {
      ...publico,
      tieneArchivo: true,
      leido: !!l,
      aviso: !l
        ? buf.length > MAX_PARA_IA
          ? "Muy grande para leerlo automáticamente (máx. 3 MB): quedó como “Otro”, editá el tipo."
          : "No se pudo leer: quedó como “Otro”, editá el tipo."
        : null,
    },
    { status: 201 }
  );
}

/** Crea el EIR o el ticket de pesada desde la foto. null si no se pudo ni guardar la foto ni leerla. */
async function derivar(tipo: "eir" | "pesada", buf: Buffer, mediaType: string) {
  const log = (e: unknown) => {
    console.error("[documentos/subir] OCR", tipo, e instanceof Error ? e.message : e);
    return null;
  };
  if (tipo === "eir") {
    const [fotoUrl, ocr] = await Promise.all([
      subirFotoEIR(buf, mediaType, "eirs").catch(() => null),
      ocrEIR(buf, mediaType).catch(log),
    ]);
    if (!fotoUrl && !ocr?.campos) return null;
    const { eir, vinculo } = await crearEirAdmin(ocr, fotoUrl);
    return {
      derivado: "eir" as const,
      id: eir.id,
      href: `/admin/eirs/${eir.id}`,
      resumen: [`EIR ${eir.numeroEIR ?? "sin número"}`, eir.contenedorNum, vinculo ? "ligado a un viaje" : "sin viaje: revisalo"].filter(Boolean).join(" · "),
      leido: !!ocr?.campos,
    };
  }
  const [fotoUrl, ocr] = await Promise.all([
    subirFotoEIR(buf, mediaType, "pesadas").catch(() => null),
    ocrPesada(buf, mediaType).catch(log),
  ]);
  if (!fotoUrl && !ocr?.campos) return null;
  const p = await crearPesadaDesdeOCR(ocr, fotoUrl, { origen: "admin", viajeIdFijo: null, contenedorFallback: null });
  return {
    derivado: "pesada" as const,
    id: p.ticket.id,
    href: "/admin/pesadas",
    resumen: ["Ticket de pesada", p.via ? "ligado a un viaje" : "sin viaje: revisalo"].join(" · "),
    leido: p.ocrOk,
  };
}
