import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { puedeVerPlata } from "@/lib/permisos";
import { datosArchivo } from "@/lib/viajes-archivo";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const body = await req.json();
  // El precio es dato de Plata: sin acceso no se puede cambiar (lib/permisos.ts).
  if (!puedeVerPlata(session)) delete body.precio;

  // Un viaje ya incluido en una liquidación no puede cambiar de chofer ni salir de los estados
  // liquidables; si la liquidación está pagada tampoco puede cambiar el precio.
  const actual = await prisma.viaje.findUnique({
    where: { id },
    select: { empleadoId: true, precio: true, liquidacion: { select: { estado: true } } },
  });
  if (actual?.liquidacion) {
    const nuevoEmpleado = body.empleadoId !== undefined ? body.empleadoId || null : actual.empleadoId;
    const nuevoPrecio = body.precio !== undefined ? (body.precio ? parseFloat(body.precio) : null) : actual.precio;
    if (nuevoEmpleado !== actual.empleadoId) {
      return NextResponse.json({ error: "El viaje está en una liquidación del chofer: borrá o rehacé la liquidación antes de cambiarlo." }, { status: 409 });
    }
    if (body.estado && !["EIR_RECIBIDO", "FACTURADO", "COBRADO"].includes(body.estado)) {
      return NextResponse.json({ error: "El viaje está liquidado: no puede volver a un estado anterior." }, { status: 409 });
    }
    if (actual.liquidacion.estado === "pagada" && nuevoPrecio !== actual.precio) {
      return NextResponse.json({ error: "La liquidación de este viaje ya está pagada: no se puede cambiar el precio." }, { status: 409 });
    }
  }

  const data = {
    ...(body.fecha !== undefined && { fecha: body.fecha ? new Date(body.fecha) : null }),
    ...(body.fechaSolicitud !== undefined && { fechaSolicitud: body.fechaSolicitud ? new Date(body.fechaSolicitud) : null }),
    ...(body.origen && { origen: body.origen }),
    ...(body.destino && { destino: body.destino }),
    ...(body.tipoCarga && { tipoCarga: body.tipoCarga }),
    ...(body.pesoVgm !== undefined && { pesoVgm: body.pesoVgm ? parseFloat(body.pesoVgm) : null }),
    ...(body.tara !== undefined && { tara: body.tara ? parseFloat(body.tara) : null }),
    ...(body.cliente && { cliente: body.cliente }),
    ...(body.empresa !== undefined && { empresa: body.empresa || null }),
    ...(body.clienteEmail !== undefined && { clienteEmail: body.clienteEmail || null }),
    ...(body.clienteTel !== undefined && { clienteTel: body.clienteTel || null }),
    ...(body.precio !== undefined && { precio: body.precio ? parseFloat(body.precio) : null }),
    ...(body.precioConIva !== undefined && { precioConIva: body.precioConIva === "true" || body.precioConIva === true }),
    ...(body.estado && { estado: body.estado }),
    ...(body.notas !== undefined && { notas: body.notas || null }),
    ...(body.nroRemito !== undefined && { nroRemito: body.nroRemito || null }),
    ...(body.vehiculoId !== undefined && { vehiculoId: body.vehiculoId || null }),
    ...(body.empleadoId !== undefined && { empleadoId: body.empleadoId || null }),
    ...(body.mensaje !== undefined && { mensaje: body.mensaje || null }),
    ...(body.clienteId !== undefined && { clienteId: body.clienteId || null }),
    ...(body.contenedorNum !== undefined && {
      contenedorNum: body.contenedorNum ? String(body.contenedorNum).toUpperCase().replace(/[^A-Z0-9]/g, "") || null : null,
    }),
    ...(body.tipoContenedor !== undefined && { tipoContenedor: body.tipoContenedor || null }),
    ...(body.booking !== undefined && { booking: body.booking || null }),
    ...(body.armador !== undefined && { armador: body.armador ? String(body.armador).toUpperCase() : null }),
    ...(body.buque !== undefined && { buque: body.buque || null }),
    ...(body.voyageNum !== undefined && { voyageNum: body.voyageNum || null }),
    // Archivar ({ archivado: true, archivadoMotivo }) / desarchivar ({ archivado: false }). Ver lib/viajes-archivo.ts.
    ...datosArchivo(body),
  };

  // `desde`: estado que el cliente vio al pedir el cambio. Si vino, solo se escribe si el viaje sigue
  // en ese estado (evita que un botón viejo haga retroceder un viaje que ya avanzó en otra pantalla).
  if (typeof body.desde === "string" && body.desde) {
    const { count } = await prisma.viaje.updateMany({ where: { id, estado: body.desde }, data });
    if (count === 0) {
      return NextResponse.json({ error: "El viaje cambió, recargá." }, { status: 409 });
    }
    return NextResponse.json(await prisma.viaje.findUnique({ where: { id } }));
  }

  const updated = await prisma.viaje.update({ where: { id }, data });

  return NextResponse.json(updated);
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  await prisma.viaje.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
