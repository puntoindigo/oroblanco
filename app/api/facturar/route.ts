import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { blobConfigurado, borrarArchivoBlob, subirArchivoBlob, tipoPorMagicBytes } from "@/lib/eir";
import { ErrorFacturar, guardarFacturaManual, viajesPorFacturar } from "@/lib/facturar";
import { validarBorrador } from "@/lib/facturar-arca";

export const maxDuration = 60;

const MAX_ARCHIVO = 4 * 1024 * 1024;
const ID_RE = /^[a-z0-9]{10,40}$/i;

/** GET /api/facturar[?todos=1] — viajes por facturar (sin agrupar). */
export async function GET(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json(await viajesPorFacturar(req.nextUrl.searchParams.get("todos") === "1"));
}

/**
 * POST /api/facturar — multipart { datos (JSON del borrador confirmado), viajeIds (JSON string[]), archivo? }.
 * Sube el PDF/foto al Blob privado, crea la factura emitida (origen "manual"), la vincula a los viajes y
 * los pasa a FACTURADO.
 */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_ARCHIVO + 64 * 1024) {
    return NextResponse.json({ error: "El archivo supera 4 MB" }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });

  let datosRaw: unknown;
  let idsRaw: unknown;
  try {
    datosRaw = JSON.parse(String(form.get("datos") ?? ""));
    idsRaw = JSON.parse(String(form.get("viajeIds") ?? ""));
  } catch {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  const v = validarBorrador(datosRaw);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const viajeIds = Array.isArray(idsRaw) ? idsRaw.filter((x): x is string => typeof x === "string" && ID_RE.test(x)) : [];
  if (!viajeIds.length || viajeIds.length !== (idsRaw as unknown[]).length || viajeIds.length > 100) {
    return NextResponse.json({ error: "Elegí al menos un viaje" }, { status: 400 });
  }

  let archivo: { url: string; tipo: string } | null = null;
  const f = form.get("archivo");
  if (f instanceof File && f.size > 0) {
    if (f.size > MAX_ARCHIVO) return NextResponse.json({ error: "El archivo supera 4 MB" }, { status: 413 });
    const buf = Buffer.from(await f.arrayBuffer());
    const tipo = tipoPorMagicBytes(buf);
    if (!tipo) return NextResponse.json({ error: "Solo PDF, JPG o PNG" }, { status: 400 });
    if (!blobConfigurado()) return NextResponse.json({ error: "El almacenamiento de archivos no está configurado" }, { status: 503 });
    const url = await subirArchivoBlob(buf, tipo, "documentos").catch((e) => {
      console.error("[facturar] blob", e instanceof Error ? e.message : e);
      return null;
    });
    if (!url) return NextResponse.json({ error: "No se pudo guardar el archivo" }, { status: 502 });
    archivo = { url, tipo };
  }

  try {
    const r = await guardarFacturaManual(v.datos, viajeIds, archivo);
    // La factura ya tenía su archivo (p. ej. doble envío): el recién subido sobra.
    if (archivo && !r.archivoUsado) await borrarArchivoBlob(archivo.url, "documentos");
    return NextResponse.json({ ok: true, ...r }, { status: r.yaExistia ? 200 : 201 });
  } catch (e) {
    if (archivo) await borrarArchivoBlob(archivo.url, "documentos");
    if (e instanceof ErrorFacturar) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[facturar] guardar", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "No se pudo guardar la factura" }, { status: 500 });
  }
}
