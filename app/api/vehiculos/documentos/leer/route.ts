import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { blobConfigurado, subirArchivoBlob, tipoPorMagicBytes } from "@/lib/eir";
import { leerDocVehiculo } from "@/lib/documento-vehiculo";
import { vincularVehiculo } from "@/lib/vinculos";

export const maxDuration = 120;

const MAX_ARCHIVO = 4 * 1024 * 1024; // límite de body de Vercel Functions: 4.5 MB
// El gateway de IA recibe el archivo en base64 (+33 %) dentro de un JSON: por encima de esto no entra.
const MAX_PARA_IA = 3.2 * 1024 * 1024;

/**
 * POST /api/vehiculos/documentos/leer — multipart con `archivo` (PDF/JPG/PNG ≤ 4 MB).
 * Guarda el archivo en el Blob privado (carpeta documentos/) y lo lee con IA. No crea nada:
 * devuelve los datos propuestos para que el admin los revise y confirme en …/confirmar.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_ARCHIVO + 64 * 1024) {
    return NextResponse.json({ error: "El archivo supera 4 MB" }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const archivo = form?.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) {
    return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });
  }
  if (archivo.size > MAX_ARCHIVO) return NextResponse.json({ error: "El archivo supera 4 MB" }, { status: 413 });
  const buf = Buffer.from(await archivo.arrayBuffer());
  const tipo = tipoPorMagicBytes(buf);
  if (!tipo) return NextResponse.json({ error: "Solo se aceptan PDF, JPG o PNG" }, { status: 400 });
  if (!blobConfigurado()) {
    return NextResponse.json({ error: "El almacenamiento de archivos no está configurado" }, { status: 503 });
  }

  const [archivoUrl, lectura] = await Promise.all([
    subirArchivoBlob(buf, tipo, "documentos").catch((e) => {
      console.error("[vehiculos/documentos/leer] blob", e instanceof Error ? e.message : e);
      return null;
    }),
    buf.length <= MAX_PARA_IA
      ? leerDocVehiculo(buf, tipo).catch((e) => {
          console.error("[vehiculos/documentos/leer] IA", e instanceof Error ? e.message : e);
          return null;
        })
      : Promise.resolve(null),
  ]);
  if (!archivoUrl) return NextResponse.json({ error: "No se pudo guardar el archivo" }, { status: 502 });

  const campos = lectura?.campos ?? null;
  const vehiculoSugeridoId = campos?.patente ? await vincularVehiculo(campos.patente) : null;
  return NextResponse.json({
    archivoUrl,
    archivoTipo: tipo,
    campos,
    vehiculoSugeridoId,
    aviso: buf.length > MAX_PARA_IA
      ? "El archivo es muy grande para leerlo automáticamente (máx. 3 MB): completá los datos a mano."
      : !campos
        ? "No se pudieron leer los datos. Completalos a mano o probá con una foto más nítida."
        : null,
  });
}
