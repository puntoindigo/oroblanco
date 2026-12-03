// Cálculos puros de cuenta corriente (sin Prisma): saldo, pendientes por factura y antigüedad de deuda.

export const TRAMOS = ["0-30", "31-60", "61-90", "+90"] as const;
export type Tramo = (typeof TRAMOS)[number];

const DIA_MS = 864e5;
export const r2 = (n: number) => Math.round(n * 100) / 100;

export function esNotaCreditoTipo(tipo: string): boolean {
  return /^NDC\b/.test(tipo);
}

export function diasDesde(fecha: Date, hoy: Date): number {
  return Math.max(0, Math.floor((hoy.getTime() - fecha.getTime()) / DIA_MS));
}

export function antiguedad(fecha: Date, hoy: Date): Tramo {
  const d = diasDesde(fecha, hoy);
  return d <= 30 ? "0-30" : d <= 60 ? "31-60" : d <= 90 ? "61-90" : "+90";
}

export type FacturaCC = {
  id: string;
  tipo: string;
  fecha: Date;
  total: number;
  aplicaciones: { pagoId: string; monto: number }[];
};

export type PendienteFactura = { id: string; importe: number; aplicado: number; pendiente: number; dias: number; tramo: Tramo };

/** Importe con signo: las notas de crédito restan. */
export function importeFirmado(f: { tipo: string; total: number }): number {
  return esNotaCreditoTipo(f.tipo) ? -Math.abs(f.total) : f.total;
}

/** Saldo = facturas (− notas de crédito) − pagos aplicados; antigüedad por fecha de cada factura. */
export function calcularCuenta(facturas: FacturaCC[], hoy: Date) {
  const tramos: Record<Tramo, number> = { "0-30": 0, "31-60": 0, "61-90": 0, "+90": 0 };
  let facturado = 0;
  let aplicado = 0;
  const pendientes: PendienteFactura[] = [];
  for (const f of facturas) {
    const importe = importeFirmado(f);
    const ap = f.aplicaciones.reduce((s, a) => s + a.monto, 0);
    const pendiente = r2(importe - ap);
    facturado += importe;
    aplicado += ap;
    const tramo = antiguedad(f.fecha, hoy);
    tramos[tramo] = r2(tramos[tramo] + pendiente);
    pendientes.push({ id: f.id, importe: r2(importe), aplicado: r2(ap), pendiente, dias: diasDesde(f.fecha, hoy), tramo });
  }
  return { facturado: r2(facturado), aplicado: r2(aplicado), saldo: r2(facturado - aplicado), tramos, pendientes };
}

/**
 * Monto aplicado de cada vínculo pago↔factura. Si `montoAplicado` es null (vínculos viejos),
 * reparte lo que queda del pago entre esos vínculos, factura más vieja primero, sin pasarse del total de la factura.
 */
export function resolverAplicaciones(
  pagos: { id: string; monto: number; links: { facturaId: string; montoAplicado: number | null; facturaFecha: Date; facturaTotal: number }[] }[]
): Map<string, number> {
  const out = new Map<string, number>(); // clave `${pagoId}:${facturaId}`
  for (const p of pagos) {
    let resto = p.monto - p.links.reduce((s, l) => s + (l.montoAplicado ?? 0), 0);
    const ordenados = [...p.links].sort((a, b) => a.facturaFecha.getTime() - b.facturaFecha.getTime());
    for (const l of ordenados) {
      let m: number;
      if (l.montoAplicado != null) m = l.montoAplicado;
      else {
        m = Math.max(0, Math.min(resto, Math.abs(l.facturaTotal)));
        resto -= m;
      }
      out.set(`${p.id}:${l.facturaId}`, r2(m));
    }
  }
  return out;
}

/**
 * Valida y normaliza las aplicaciones de un cobro nuevo. Devuelve el error o la lista limpia.
 * `pendientes` = pendiente actual de cada factura del cliente.
 */
export function validarAplicaciones(
  monto: number,
  aplicaciones: { facturaId: string; monto: number }[],
  pendientes: Map<string, number>
): { error: string } | { aplicaciones: { facturaId: string; monto: number }[] } {
  if (!Number.isFinite(monto) || monto <= 0 || monto > 1e11) return { error: "Monto inválido" };
  const vistos = new Set<string>();
  const limpias: { facturaId: string; monto: number }[] = [];
  let suma = 0;
  for (const a of aplicaciones) {
    if (vistos.has(a.facturaId)) return { error: "Factura repetida en la aplicación" };
    vistos.add(a.facturaId);
    if (!Number.isFinite(a.monto) || a.monto < 0) return { error: "Monto aplicado inválido" };
    if (a.monto === 0) continue;
    const pend = pendientes.get(a.facturaId);
    if (pend === undefined) return { error: "Una de las facturas no es de este cliente" };
    if (a.monto > pend + 0.01) return { error: "Se aplica más que el pendiente de una factura" };
    suma += a.monto;
    limpias.push({ facturaId: a.facturaId, monto: r2(a.monto) });
  }
  if (suma > monto + 0.01) return { error: "Lo aplicado supera el monto del cobro" };
  return { aplicaciones: limpias };
}
