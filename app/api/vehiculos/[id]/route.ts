import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { parseKm } from "@/lib/mantenimiento-calculo";
import { ESTADOS_TPR } from "@/lib/constants";
import { logBorrado } from "@/lib/auditoria";
import { borrarArchivoBlob } from "@/lib/eir";
import { parseFechaDoc } from "@/lib/vencimientos";
import { invalidarSeguros } from "@/lib/seguros-cache";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const body = await req.json();

  const { patente, marca, modelo, anio, tipo, motor, chasis, ciaSeguro, activo, kmActual, tpr, seguroPagoHasta, telepase, telepaseAlta } = body;
  const data: Record<string, unknown> = {};
  if (patente !== undefined) data.patente = patente.toUpperCase().replace(/\s/g, "");
  if (marca !== undefined) data.marca = marca;
  if (modelo !== undefined) data.modelo = modelo;
  if (anio !== undefined) data.anio = anio ? parseInt(anio) : null;
  if (tipo !== undefined) data.tipo = tipo;
  if (motor !== undefined) data.motor = motor || null;
  if (chasis !== undefined) data.chasis = chasis || null;
  if (ciaSeguro !== undefined) data.ciaSeguro = ciaSeguro || null;
  if (activo !== undefined) data.activo = activo;
  if (telepase !== undefined) data.telepase = String(telepase ?? "").trim().slice(0, 40) || null;
  if (telepaseAlta !== undefined) {
    const f = parseFechaDoc(telepaseAlta);
    if (f === "invalida") return NextResponse.json({ error: "Fecha de alta del TelePASE inválida" }, { status: 400 });
    data.telepaseAlta = f;
  }
  if (tpr !== undefined) {
    if (tpr && !ESTADOS_TPR[tpr]) return NextResponse.json({ error: "Estado TPR inválido" }, { status: 400 });
    data.tpr = tpr || null;
  }
  if (seguroPagoHasta !== undefined) {
    // Pago del seguro confirmado a mano (sin recibo cargado): "YYYY-MM-DD", o vacío para borrarlo.
    const f = parseFechaDoc(seguroPagoHasta);
    if (f === "invalida") return NextResponse.json({ error: "Fecha de pago inválida" }, { status: 400 });
    data.seguroPagoHasta = f;
  }
  if (kmActual !== undefined) {
    const km = parseKm(kmActual);
    if (km === undefined) return NextResponse.json({ error: "Km actual inválido (entero positivo)" }, { status: 400 });
    data.kmActual = km;
  }

  try {
    const updated = await prisma.vehiculo.update({ where: { id }, data });
    invalidarSeguros();
    return NextResponse.json(updated);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2002") return NextResponse.json({ error: "Ya existe otro vehículo con esa patente" }, { status: 409 });
    if (code === "P2025") return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    throw e;
  }
}

/**
 * DELETE /api/vehiculos/[id] — solo si no tiene historial (viajes, gastos, mantenimientos, EIR,
 * pesadas): en ese caso hay que desactivarlo. Sus documentos (póliza, VTV…) se borran con él.
 */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const v = await prisma.vehiculo.findUnique({
    where: { id },
    select: {
      patente: true,
      _count: { select: { viajes: true, gastos: true, mantenimientos: true, eirs: true, pesadas: true } },
    },
  });
  if (!v) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const c = v._count;
  const historial = [
    c.viajes && `${c.viajes} viaje(s)`,
    c.gastos && `${c.gastos} gasto(s)`,
    c.mantenimientos && `${c.mantenimientos} mantenimiento(s)`,
    c.eirs && `${c.eirs} EIR`,
    c.pesadas && `${c.pesadas} pesada(s)`,
  ].filter(Boolean);
  if (historial.length) {
    return NextResponse.json(
      { error: `${v.patente} tiene ${historial.join(", ")}: desactivalo en lugar de borrarlo.` },
      { status: 409 }
    );
  }

  let archivos: string[];
  try {
    archivos = await prisma.$transaction(async (tx) => {
      const docs = await tx.documento.findMany({ where: { vehiculoId: id }, select: { archivoUrl: true } });
      await tx.documento.deleteMany({ where: { vehiculoId: id } });
      await tx.vehiculo.delete({ where: { id } });
      return docs.map((d) => d.archivoUrl).filter((u): u is string => !!u);
    });
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2003") {
      return NextResponse.json({ error: "Tiene registros asociados: desactivalo en lugar de borrarlo." }, { status: 409 });
    }
    if (code === "P2025") return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    throw e;
  }
  logBorrado("vehiculo", id, session.email);
  // Archivos de sus documentos, si ningún otro documento los usa.
  for (const url of new Set(archivos)) {
    if (!(await prisma.documento.count({ where: { archivoUrl: url } }))) await borrarArchivoBlob(url, "documentos");
  }
  invalidarSeguros();
  return NextResponse.json({ ok: true });
}
