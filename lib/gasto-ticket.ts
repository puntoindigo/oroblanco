// Gasto rápido con foto del ticket — parte de servidor (IA, Prisma). Lo puro está en lib/gastos-ocr.ts.
import { prisma } from "./prisma";
import { IA_SITE_ID } from "./ia";
import { visionIA } from "./eir";
import { vincularGasto } from "./facturas-recibidas";
import { elegirFacturaParaGasto, parsearLecturaGasto, PROMPT_GASTO, type LecturaGasto } from "./gastos-ocr";

/** Lee el ticket con el gateway de IA. null si no se pudo. */
export async function leerTicketGasto(imagen: Buffer, mediaType: string): Promise<LecturaGasto | null> {
  const r = await visionIA(imagen, mediaType, PROMPT_GASTO, `${IA_SITE_ID}-gasto`);
  return parsearLecturaGasto(r.raw);
}

/**
 * Si el gasto tiene CUIT de proveedor y coincide con una factura recibida importada de ARCA (sin gasto), la
 * concilia (Factura.gastoId) con la lógica de siempre. Devuelve la factura conciliada o null. No lanza.
 */
export async function conciliarGastoConRecibida(gastoId: string) {
  try {
    const g = await prisma.gasto.findUnique({
      where: { id: gastoId },
      select: { proveedorCuit: true, nroComprobante: true, monto: true, fecha: true, factura: { select: { id: true } } },
    });
    if (!g?.proveedorCuit || g.factura) return null;
    const facturas = await prisma.factura.findMany({
      where: {
        movimiento: "recibida",
        gastoId: null,
        // Las importadas de ARCA guardan solo dígitos; las cargadas a mano pueden tener guiones.
        cuit: { in: [g.proveedorCuit, `${g.proveedorCuit.slice(0, 2)}-${g.proveedorCuit.slice(2, 10)}-${g.proveedorCuit.slice(10)}`] },
        fecha: { gte: new Date(g.fecha.getTime() - 120 * 864e5), lte: new Date(g.fecha.getTime() + 120 * 864e5) },
      },
      select: { id: true, cuit: true, puntoVenta: true, numero: true, total: true, fecha: true, tipo: true },
      take: 500,
    });
    const f = elegirFacturaParaGasto(g, facturas);
    if (!f) return null;
    await vincularGasto(f.id, gastoId);
    return { id: f.id, tipo: f.tipo, puntoVenta: f.puntoVenta, numero: f.numero };
  } catch (e) {
    console.error("[gastos] conciliar:", e instanceof Error ? e.message : e);
    return null;
  }
}
