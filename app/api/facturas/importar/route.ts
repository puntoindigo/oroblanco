import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { MAX_ARCHIVO_BYTES, parsearMisComprobantes, textoDesdeArchivo } from "@/lib/comprobantes-arca";
import { importarRecibidas, recibidasParaConciliar, vincularGasto } from "@/lib/facturas-recibidas";

export const maxDuration = 60;

const ID_RE = /^[a-z0-9]{10,40}$/i;

/** GET /api/facturas/importar — últimas recibidas con propuestas de conciliación. */
export async function GET() {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json({ recibidas: await recibidasParaConciliar() });
}

/** POST multipart { archivo } — CSV o ZIP de "Mis Comprobantes Recibidos" (≤ 2 MB). */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const largo = Number(req.headers.get("content-length") ?? 0);
  if (largo > MAX_ARCHIVO_BYTES + 64 * 1024) return NextResponse.json({ error: "El archivo supera 2 MB" }, { status: 413 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("archivo");
  if (!(file instanceof File)) return NextResponse.json({ error: "Falta el archivo (campo 'archivo')" }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: "El archivo está vacío" }, { status: 400 });
  if (file.size > MAX_ARCHIVO_BYTES) return NextResponse.json({ error: "El archivo supera 2 MB" }, { status: 413 });
  if (!/\.(csv|zip|txt)$/i.test(file.name)) {
    return NextResponse.json({ error: "Subí el .csv o el .zip que descarga ARCA" }, { status: 400 });
  }

  try {
    const texto = textoDesdeArchivo(Buffer.from(await file.arrayBuffer()));
    const p = parsearMisComprobantes(texto);
    if (p.movimiento !== "recibida") {
      return NextResponse.json(
        { error: "Este archivo es de comprobantes Emitidos. Las emitidas se traen con 'Sincronizar con ARCA'." },
        { status: 400 }
      );
    }
    const r = await importarRecibidas(p.filas);
    return NextResponse.json({
      ok: true,
      leidas: p.filas.length,
      ...r,
      errores: p.errores.slice(0, 50),
      totalErrores: p.errores.length,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo leer el archivo";
    return NextResponse.json({ error: msg.slice(0, 300) }, { status: 400 });
  }
}

/** PUT { facturaId, gastoId | null } — vincula/desvincula una recibida con un gasto. */
export async function PUT(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { facturaId?: unknown; gastoId?: unknown } | null;
  const facturaId = typeof body?.facturaId === "string" && ID_RE.test(body.facturaId) ? body.facturaId : null;
  const gastoId = body?.gastoId === null ? null : typeof body?.gastoId === "string" && ID_RE.test(body.gastoId) ? body.gastoId : undefined;
  if (!facturaId || gastoId === undefined) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  try {
    await vincularGasto(facturaId, gastoId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error" }, { status: 422 });
  }
}
