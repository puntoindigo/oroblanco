import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { subirArchivoBlob, tipoPorMagicBytes } from "@/lib/eir";
import { leerTicketGasto } from "@/lib/gasto-ticket";
import { vehiculoPorPatente } from "@/lib/gastos-ocr";

export const maxDuration = 120;

const MAX_ARCHIVO = 4 * 1024 * 1024; // límite de body de Vercel Functions: 4.5 MB
const MAX_PARA_IA = 3.2 * 1024 * 1024; // el gateway recibe base64 (+33 %) en JSON

/** WebP: "RIFF....WEBP" (tipoPorMagicBytes cubre PDF, JPG y PNG). */
function esWebp(b: Uint8Array) {
  return b.length >= 12 && String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP";
}

/**
 * POST /api/gastos/ocr — multipart { foto } (JPG, PNG, WebP o PDF). Lee el ticket con IA, guarda la imagen
 * en el Blob privado (gastos/) y devuelve el borrador para confirmar. No crea el gasto: eso es
 * POST /api/gastos/ticket con lo que el usuario confirmó.
 */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_ARCHIVO + 64 * 1024) {
    return NextResponse.json({ error: "La foto supera 4 MB" }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const foto = form?.get("foto");
  if (!(foto instanceof File) || foto.size === 0) return NextResponse.json({ error: "Falta la foto" }, { status: 400 });
  if (foto.size > MAX_ARCHIVO) return NextResponse.json({ error: "La foto supera 4 MB" }, { status: 413 });
  const buf = Buffer.from(await foto.arrayBuffer());
  const tipo = tipoPorMagicBytes(buf) ?? (esWebp(buf) ? "image/webp" : null);
  if (!tipo) return NextResponse.json({ error: "Solo fotos (JPG, PNG, WebP) o PDF" }, { status: 400 });

  const [comprobanteUrl, lectura] = await Promise.all([
    subirArchivoBlob(buf, tipo, "gastos").catch((e) => {
      console.error("[gastos/ocr] Blob:", e instanceof Error ? e.message : e);
      return null;
    }),
    buf.length <= MAX_PARA_IA
      ? leerTicketGasto(buf, tipo).catch((e) => {
          console.error("[gastos/ocr] IA:", e instanceof Error ? e.message : e);
          return null;
        })
      : Promise.resolve(null),
  ]);

  let vehiculoId: string | null = null;
  let duplicado: { id: string; descripcion: string } | null = null;
  if (lectura) {
    const [vehiculos, previo] = await Promise.all([
      lectura.patente ? prisma.vehiculo.findMany({ select: { id: true, patente: true } }) : Promise.resolve([]),
      lectura.cuit && lectura.nroComprobante
        ? prisma.gasto.findFirst({
            where: { proveedorCuit: lectura.cuit, nroComprobante: lectura.nroComprobante },
            select: { id: true, descripcion: true },
          })
        : Promise.resolve(null),
    ]);
    vehiculoId = vehiculoPorPatente(lectura.patente, vehiculos);
    duplicado = previo;
  }

  const avisos: string[] = [];
  if (!lectura) avisos.push("No se pudo leer el ticket: completá los datos a mano.");
  else if (!lectura.monto) avisos.push("No se leyó el total: revisalo.");
  if (lectura?.patente && !vehiculoId) avisos.push(`La patente ${lectura.patente} no coincide con ningún vehículo.`);
  if (duplicado) avisos.push(`Ya hay un gasto con ese comprobante: “${duplicado.descripcion}”.`);
  if (!comprobanteUrl) avisos.push("La foto no se guardó (almacenamiento no disponible); el gasto se carga igual.");

  return NextResponse.json({ lectura, vehiculoId, comprobanteUrl, avisos, duplicadoId: duplicado?.id ?? null });
}
