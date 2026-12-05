// "Por facturar": consultas y guardado (solo servidor, usa Prisma). La lógica pura está en
// lib/facturar-calculo.ts (agrupado, IVA, textos) y lib/facturar-arca.ts (nombre de archivo, lectura IA).
import { Prisma, type EstadoViaje } from "@prisma/client";
import { prisma } from "./prisma";
import { NO_ARCHIVADO } from "./viajes-archivo";
import { visionIA } from "./eir";
import { IA_SITE_ID } from "./ia";
import { soloDigitosCuit } from "./comprobantes-arca";
import { conflictoFacturar, estadoViajesFacturados, totalPorFacturar, type ViajeFacturable } from "./facturar-calculo";
import { parsearLecturaFactura, PROMPT_FACTURA, type BorradorFactura, type LecturaFactura } from "./facturar-arca";

/**
 * Regla de "por facturar":
 * - Viaje realizado = EIR_RECIBIDO (mismo criterio que la alerta "Sin facturar" del inicio y las liquidaciones).
 * - Sin factura EMITIDA vinculada, ni por Factura.viajeId ni por el puente FacturaViaje.
 * - Con `incluirOtros`: también PENDIENTE / EN_CURSO / EN_TPR con fecha ya pasada (fletes sin EIR que nadie
 *   cerró) y FACTURADO sin factura cargada (marcados a mano, falta adjuntar el comprobante).
 * Nunca PRESUPUESTO, CANCELADO ni COBRADO, ni archivados (lib/viajes-archivo.ts).
 * El `where` se exporta para contar sin traer los viajes (inicio).
 */
export function wherePorFacturar(incluirOtros = false, ahora = new Date()): Prisma.ViajeWhereInput {
  const sinFactura: Prisma.ViajeWhereInput = {
    facturas: { none: { movimiento: "emitida" } },
    facturasViaje: { none: { factura: { movimiento: "emitida" } } },
  };
  const otros: Prisma.ViajeWhereInput[] = incluirOtros
    ? [
        { estado: { in: ["PENDIENTE", "EN_CURSO", "EN_TPR"] as EstadoViaje[] }, fecha: { lt: ahora } },
        { estado: "FACTURADO" },
      ]
    : [];
  return { AND: [NO_ARCHIVADO, sinFactura, { OR: [{ estado: "EIR_RECIBIDO" }, ...otros] }] };
}

export async function viajesPorFacturar(incluirOtros = false, ahora = new Date()): Promise<ViajeFacturable[]> {
  const viajes = await prisma.viaje.findMany({
    where: wherePorFacturar(incluirOtros, ahora),
    select: {
      id: true, numero: true, estado: true, fecha: true, createdAt: true, origen: true, destino: true, contenedorNum: true,
      precio: true, precioConIva: true, cliente: true, empresa: true, clienteId: true,
      clienteRel: { select: { nombre: true, empresa: true, cuit: true, condicionIva: true } },
    },
    orderBy: [{ fecha: "asc" }, { createdAt: "asc" }],
    take: 500,
  });
  return viajes.map((v) => {
    const c = v.clienteRel;
    const cuit = soloDigitosCuit(c?.cuit);
    return {
      id: v.id,
      numero: v.numero,
      estado: v.estado,
      fecha: (v.fecha ?? v.createdAt).toISOString(),
      origen: v.origen,
      destino: v.destino,
      contenedor: v.contenedorNum,
      precio: v.precio,
      precioConIva: v.precioConIva,
      clienteId: v.clienteId,
      clienteNombre: (c ? c.empresa?.trim() || c.nombre : v.empresa?.trim() || v.cliente).trim() || "Sin cliente",
      cuit: cuit.length === 11 ? cuit : null,
      condicionIva: c?.condicionIva ?? null,
    };
  });
}

/**
 * Contador del inicio: cantidad y total (con IVA, igual que /admin/facturar) de los viajes por facturar,
 * trayendo solo precio y precioConIva (sin el límite de 500 de la lista).
 */
export async function resumenPorFacturar(): Promise<{ cantidad: number; total: number }> {
  const filas = await prisma.viaje.findMany({ where: wherePorFacturar(), select: { precio: true, precioConIva: true } });
  return { cantidad: filas.length, total: totalPorFacturar(filas) };
}

/** Lee la factura (PDF o foto) con el gateway de IA. null si no se pudo. */
export async function leerFacturaIA(archivo: Buffer, mediaType: string): Promise<LecturaFactura | null> {
  const r = await visionIA(archivo, mediaType, PROMPT_FACTURA, `${IA_SITE_ID}-factura`);
  return parsearLecturaFactura(r.raw);
}

export class ErrorFacturar extends Error {
  constructor(message: string, public status = 422) {
    super(message);
  }
}

/**
 * Guarda la factura emitida a mano y la vincula a los viajes: Factura (movimiento "emitida", origen "manual",
 * viajeId = primer viaje por compatibilidad) + una fila FacturaViaje por viaje + viajes a FACTURADO
 * (o COBRADO si esa factura ya estaba cobrada).
 * Si ese comprobante ya estaba cargado (p. ej. traído por la sincronización con ARCA, o un doble envío),
 * no se duplica: se le suma el archivo (si no tenía) y los viajes. `archivoUsado` = false si el archivo
 * subido no quedó guardado (la factura ya tenía uno): quien llama tiene que borrarlo del Blob.
 */
export async function guardarFacturaManual(
  datos: BorradorFactura,
  viajeIds: string[],
  archivo: { url: string; tipo: string } | null
): Promise<{ facturaId: string; yaExistia: boolean; viajes: number; estado: "FACTURADO" | "COBRADO"; archivoUsado: boolean }> {
  try {
    return await guardarUnaVez(datos, viajeIds, archivo);
  } catch (e) {
    // Doble envío simultáneo: el otro creó la factura entre nuestro findFirst y el create (unique
    // [movimiento, tipo, puntoVenta, numero, cuit]). Se reintenta una vez: ahora entra por `previa`.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return guardarUnaVez(datos, viajeIds, archivo);
    }
    throw e;
  }
}

async function guardarUnaVez(
  datos: BorradorFactura,
  viajeIds: string[],
  archivo: { url: string; tipo: string } | null
): Promise<{ facturaId: string; yaExistia: boolean; viajes: number; estado: "FACTURADO" | "COBRADO"; archivoUsado: boolean }> {
  const ids = [...new Set(viajeIds)];
  return prisma.$transaction(async (tx) => {
    const viajes = await tx.viaje.findMany({
      where: { id: { in: ids } },
      select: {
        id: true, estado: true, fecha: true, createdAt: true,
        clienteRel: { select: { cuit: true } },
        facturas: { where: { movimiento: "emitida" }, select: { id: true } },
        facturasViaje: { where: { factura: { movimiento: "emitida" } }, select: { facturaId: true } },
      },
    });
    if (viajes.length !== ids.length) throw new ErrorFacturar("Algún viaje ya no existe. Recargá la página.", 404);
    if (viajes.some((v) => v.estado === "PRESUPUESTO" || v.estado === "CANCELADO")) {
      throw new ErrorFacturar("No se puede facturar un presupuesto ni un viaje cancelado.");
    }
    // El primero por fecha queda como viajeId (lo que muestra el resto del admin).
    const orden = [...viajes].sort((a, b) => (a.fecha ?? a.createdAt).getTime() - (b.fecha ?? b.createdAt).getTime());

    const previa = await tx.factura.findFirst({
      where: { movimiento: "emitida", tipo: datos.tipo, puntoVenta: datos.puntoVenta, numero: datos.numero },
      select: { id: true, archivoUrl: true, viajeId: true, cuit: true, estado: true },
    });
    if (previa && previa.cuit && datos.cuit && previa.cuit !== datos.cuit) {
      throw new ErrorFacturar(
        `La ${datos.tipo} ${datos.puntoVenta}-${datos.numero} ya está cargada para otro CUIT (${previa.cuit}). Revisá el número.`,
        409
      );
    }
    const conflicto = conflictoFacturar(
      viajes.map((v) => ({
        id: v.id,
        facturasEmitidas: [...v.facturas.map((f) => f.id), ...v.facturasViaje.map((f) => f.facturaId)],
        cuitCliente: soloDigitosCuit(v.clienteRel?.cuit) || null,
      })),
      previa?.id ?? null,
      datos.cuit
    );
    if (conflicto) throw new ErrorFacturar(conflicto, 409);

    const archivoUsado = !!archivo && (!previa || !previa.archivoUrl);
    const facturaId = previa
      ? (
          await tx.factura.update({
            where: { id: previa.id },
            data: {
              ...(archivoUsado && archivo ? { archivoUrl: archivo.url, archivoTipo: archivo.tipo } : {}),
              ...(previa.viajeId ? {} : { viajeId: orden[0].id }),
            },
            select: { id: true },
          })
        ).id
      : (
          await tx.factura.create({
            data: {
              movimiento: "emitida",
              origen: "manual",
              tipo: datos.tipo,
              puntoVenta: datos.puntoVenta,
              numero: datos.numero,
              fecha: new Date(`${datos.fecha}T00:00:00Z`),
              cuit: datos.cuit,
              razonSocial: datos.razonSocial,
              montoNeto: datos.montoNeto,
              iva: datos.iva,
              otrosTributos: 0,
              total: datos.total,
              viajeId: orden[0].id,
              archivoUrl: archivo?.url ?? null,
              archivoTipo: archivo?.tipo ?? null,
            },
            select: { id: true },
          })
        ).id;

    await tx.facturaViaje.createMany({
      data: orden.map((v) => ({ facturaId, viajeId: v.id })),
      skipDuplicates: true,
    });
    // Si la factura ya estaba cobrada, los viajes quedan cobrados. Nunca retrocede un COBRADO.
    const estado = estadoViajesFacturados(previa?.estado);
    await tx.viaje.updateMany({
      where: { id: { in: ids }, estado: { notIn: ["COBRADO", "PRESUPUESTO", "CANCELADO"] } },
      data: { estado },
    });
    return { facturaId, yaExistia: !!previa, viajes: ids.length, estado, archivoUsado };
  });
}
