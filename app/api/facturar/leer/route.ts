import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { tipoPorMagicBytes } from "@/lib/eir";
import { leerFacturaIA } from "@/lib/facturar";
import { esNotaCredito } from "@/lib/comprobantes-arca";
import { parsearFlete, textoRuta } from "@/lib/flete-descripcion";
import {
  armarBorrador, difiereTotal, ERROR_NOTA_CREDITO, parsearNombreArchivoArca, validarBorrador, type BorradorFactura,
} from "@/lib/facturar-arca";

export const maxDuration = 120;

const MAX_ARCHIVO = 4 * 1024 * 1024; // límite de body de Vercel Functions: 4.5 MB
const MAX_PARA_IA = 3.2 * 1024 * 1024; // el gateway recibe base64 (+33 %) en JSON

/**
 * POST /api/facturar/leer — multipart { archivo, esperado } (esperado = JSON con lo que surge de los viajes
 * elegidos). Lee la factura (nombre de archivo de ARCA + IA) y devuelve el borrador para confirmar.
 * No guarda nada: el archivo se sube recién al confirmar (POST /api/facturar).
 */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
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

  let esperadoRaw: unknown = null;
  try {
    esperadoRaw = JSON.parse(String(form?.get("esperado") ?? "null"));
  } catch {
    /* sin esperado */
  }
  const v = validarBorrador(esperadoRaw);
  // Lo esperado puede venir incompleto (sin número todavía): se usa como base tal cual.
  const o = (esperadoRaw && typeof esperadoRaw === "object" ? esperadoRaw : {}) as Partial<BorradorFactura>;
  const esperado: BorradorFactura =
    "datos" in v
      ? v.datos
      : {
          tipo: typeof o.tipo === "string" ? o.tipo : "FAC A",
          puntoVenta: "",
          numero: "",
          fecha: new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10),
          cuit: typeof o.cuit === "string" ? o.cuit.replace(/\D/g, "") : "",
          razonSocial: typeof o.razonSocial === "string" ? o.razonSocial.slice(0, 200) : "",
          montoNeto: typeof o.montoNeto === "number" ? o.montoNeto : 0,
          iva: typeof o.iva === "number" ? o.iva : 0,
          total: typeof o.total === "number" ? o.total : 0,
        };

  const porNombre = parsearNombreArchivoArca(archivo.name);
  const lectura =
    buf.length <= MAX_PARA_IA
      ? await leerFacturaIA(buf, tipoArchivo).catch((e) => {
          console.error("[facturar/leer] IA", e instanceof Error ? e.message : e);
          return null;
        })
      : null;
  const borrador = armarBorrador(esperado, lectura, porNombre);

  const avisos: string[] = [];
  if (esNotaCredito(borrador.tipo)) avisos.push(ERROR_NOTA_CREDITO);
  if (!lectura) avisos.push("No se pudo leer el archivo automáticamente: completá los datos a mano.");
  if (lectura?.total != null && difiereTotal(lectura.total, esperado.total)) {
    avisos.push(`El total de la factura no coincide con el de los viajes elegidos (${esperado.total.toFixed(2)}).`);
  }
  if (lectura?.cuit && esperado.cuit && lectura.cuit !== esperado.cuit) {
    avisos.push("El CUIT del receptor no coincide con el del cliente.");
  }
  if (porNombre && lectura?.numero && lectura.numero !== porNombre.numero) {
    avisos.push("El número leído no coincide con el del nombre del archivo: se usó el del archivo.");
  }
  // "Flete a X" / "Flete desde X" / "Flete local" → origen/destino sugerido (Convenio Multilateral).
  // Facturas iguales (mismo cliente, descripción e importe) son viajes distintos: no se avisa como duplicado.
  const flete = parsearFlete(lectura?.descripcion);
  if (flete) avisos.push(`La factura dice «${lectura?.descripcion}»: ${textoRuta(flete)}.`);
  return NextResponse.json({ borrador, leido: !!lectura || !!porNombre, avisos, flete });
}
