import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { nuevoTrackingToken } from "@/lib/tracking";
import { digitosTel, ErrorValidacion } from "@/lib/tarifas-calculo";
import { buscarClientePorCuitOTel, validarCotizacion, validarCuit } from "@/lib/presupuestos";

/**
 * Confirma el presupuesto: pasa a PENDIENTE con el precio cotizado, vincula (o crea) el Cliente por
 * CUIT/teléfono si se cargan y genera el trackingToken del link del chofer. No envía nada a nadie.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  try {
    const body = ((await req.json()) ?? {}) as Record<string, unknown>;
    const cot = validarCotizacion(body);
    const cuit = validarCuit(body.cuit);
    const telRaw = typeof body.clienteTel === "string" ? body.clienteTel.trim() : "";
    if (telRaw.length > 25 || (telRaw && digitosTel(telRaw).length < 6)) throw new ErrorValidacion("Teléfono inválido");
    const fecha = typeof body.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.fecha)
      ? new Date(`${body.fecha}T12:00:00-03:00`)
      : null;

    const v = await prisma.viaje.findUnique({
      where: { id },
      select: {
        estado: true, cliente: true, empresa: true, clienteEmail: true, clienteTel: true,
        clienteId: true, trackingToken: true, respondidoAt: true,
      },
    });
    if (!v) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    if (v.estado !== "PRESUPUESTO") {
      return NextResponse.json({ error: "Este presupuesto ya fue confirmado o descartado" }, { status: 409 });
    }

    const tel = telRaw || v.clienteTel || null;
    let clienteId = v.clienteId;
    let clienteCreado = false;
    if (!clienteId && (cuit || tel)) {
      // Solo por CUIT cargado por el operador: el teléfono lo escribe el público y podría ser el de
      // otro cliente (se vincularía el viaje y la cotización imprimiría sus datos).
      const existente = cuit ? await buscarClientePorCuitOTel(cuit, null) : null;
      if (existente) {
        clienteId = existente.id;
        // Completa el CUIT del cliente existente si no lo tenía.
        if (cuit && !existente.cuit) await prisma.cliente.update({ where: { id: existente.id }, data: { cuit } });
      } else {
        const nuevo = await prisma.cliente.create({
          data: {
            nombre: v.cliente,
            empresa: v.empresa,
            email: v.clienteEmail,
            tel,
            cuit,
            notas: "Alta automática al confirmar un presupuesto",
          },
          select: { id: true },
        });
        clienteId = nuevo.id;
        clienteCreado = true;
      }
    }

    // updateMany con estado en el where: si otro usuario lo confirmó/descartó en paralelo, no pisa nada.
    const r = await prisma.viaje.updateMany({
      where: { id, estado: "PRESUPUESTO" },
      data: {
        estado: "PENDIENTE",
        precio: cot.precio,
        precioConIva: cot.precioConIva,
        ...(cot.tipoContenedor !== undefined && { tipoContenedor: cot.tipoContenedor }),
        ...(tel && tel !== v.clienteTel && { clienteTel: tel }),
        ...(fecha && { fecha }),
        clienteId,
        trackingToken: v.trackingToken ?? nuevoTrackingToken(),
        ...(!v.respondidoAt && { respondidoAt: new Date() }),
      },
    });
    if (!r.count) return NextResponse.json({ error: "Este presupuesto ya fue confirmado o descartado" }, { status: 409 });
    return NextResponse.json({ ok: true, id, clienteId, clienteCreado });
  } catch (e) {
    if (e instanceof ErrorValidacion || e instanceof SyntaxError) {
      return NextResponse.json({ error: e instanceof ErrorValidacion ? e.message : "Datos inválidos" }, { status: 400 });
    }
    throw e;
  }
}
