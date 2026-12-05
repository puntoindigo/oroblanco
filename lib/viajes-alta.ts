import type { Prisma } from "@prisma/client";
import { nuevoTrackingToken } from "./tracking";

/**
 * Datos de alta de un viaje a partir del body del formulario (POST /api/viajes). Compartido con el
 * alta rápida por voz (POST /api/viajes/rapido/crear) para que ambas apliquen las mismas reglas.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function datosAltaViaje(body: any): Prisma.ViajeUncheckedCreateInput {
  const {
    fecha, fechaSolicitud, origen, destino, tipoCarga,
    pesoVgm, tara, cliente, empresa, clienteEmail, clienteTel,
    precio, precioConIva, notas, nroRemito, estado, vehiculoId, empleadoId, mensaje, clienteId,
    contenedorNum, tipoContenedor, booking, armador, buque, voyageNum,
  } = body;

  return {
    fecha: fecha ? new Date(fecha) : null,
    fechaSolicitud: fechaSolicitud ? new Date(fechaSolicitud) : null,
    origen,
    destino,
    tipoCarga: tipoCarga || "Carga General",
    pesoVgm: pesoVgm ? parseFloat(pesoVgm) : null,
    tara: tara ? parseFloat(tara) : null,
    cliente,
    empresa: empresa || null,
    clienteEmail: clienteEmail || null,
    clienteTel: clienteTel || null,
    precio: precio ? parseFloat(precio) : null,
    precioConIva: precioConIva === "false" || precioConIva === false ? false : true,
    notas: notas || null,
    nroRemito: nroRemito || null,
    estado: estado || "PENDIENTE",
    vehiculoId: vehiculoId || null,
    empleadoId: empleadoId || null,
    mensaje: mensaje || null,
    clienteId: clienteId || null,
    contenedorNum: contenedorNum ? String(contenedorNum).toUpperCase().replace(/[^A-Z0-9]/g, "") || null : null,
    tipoContenedor: tipoContenedor || null,
    booking: booking || null,
    armador: armador ? String(armador).toUpperCase() : null,
    buque: buque || null,
    voyageNum: voyageNum || null,
    trackingToken: nuevoTrackingToken(),
  };
}
