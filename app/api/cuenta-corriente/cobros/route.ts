import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { registrarCobro, TIPOS_COBRO } from "@/lib/cuenta-corriente";

const ID_RE = /^[a-z0-9]{10,40}$/i;

function fecha(v: unknown): Date | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T12:00:00Z`);
  return isNaN(d.getTime()) || d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100 ? null : d;
}

/**
 * POST /api/cuenta-corriente/cobros
 * { clienteId, fecha: "aaaa-mm-dd", monto, tipo, nroCheque?, fechaAcreditacion?, notas?, aplicaciones: [{ facturaId, monto }] }
 */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  const clienteId = typeof b.clienteId === "string" && ID_RE.test(b.clienteId) ? b.clienteId : null;
  const f = fecha(b.fecha);
  const monto = typeof b.monto === "number" ? b.monto : Number(b.monto);
  const tipo = typeof b.tipo === "string" && TIPOS_COBRO[b.tipo] ? b.tipo : null;
  if (!clienteId || !f || !tipo || !Number.isFinite(monto) || monto <= 0) {
    return NextResponse.json({ error: "Faltan datos: cliente, fecha, monto (> 0) y forma de cobro" }, { status: 400 });
  }
  const fechaAcreditacion = b.fechaAcreditacion ? fecha(b.fechaAcreditacion) : null;
  if (b.fechaAcreditacion && !fechaAcreditacion) return NextResponse.json({ error: "Fecha de acreditación inválida" }, { status: 400 });

  const raw = Array.isArray(b.aplicaciones) ? b.aplicaciones : [];
  if (raw.length > 500) return NextResponse.json({ error: "Demasiadas facturas" }, { status: 400 });
  const aplicaciones: { facturaId: string; monto: number }[] = [];
  for (const a of raw as Record<string, unknown>[]) {
    const facturaId = typeof a?.facturaId === "string" && ID_RE.test(a.facturaId) ? a.facturaId : null;
    const m = typeof a?.monto === "number" ? a.monto : Number(a?.monto);
    if (!facturaId || !Number.isFinite(m)) return NextResponse.json({ error: "Aplicación inválida" }, { status: 400 });
    aplicaciones.push({ facturaId, monto: m });
  }
  const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

  try {
    const r = await registrarCobro({
      clienteId,
      fecha: f,
      monto,
      tipo,
      nroCheque: texto(b.nroCheque, 50),
      fechaAcreditacion,
      notas: texto(b.notas, 2000),
      aplicaciones,
    });
    return NextResponse.json({ ok: true, ...r }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error" }, { status: 422 });
  }
}
