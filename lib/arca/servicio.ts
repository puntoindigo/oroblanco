// Orquesta credenciales + WSAA + WSFE para las rutas de la API.
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { guardarSecreto } from "../config-secreto";
import { credenciales, guardarConfig, K, leerConfig, type Ambiente } from "./config";
import { generarClaveYCsr, validarCertificado, type InfoCertificado } from "./crypto";
import { obtenerTA } from "./wsaa";
import { SERVICIOS_PADRON } from "./padron";
import { feDummy, solicitarCAE, ultimoAutorizado } from "./wsfe";
import { calcularImportes, deYyyymmdd, elegirComprobante, TIPOS, yyyymmdd } from "./factura";

/** Todos los TA cacheados (wsfe y padrón), que dejan de servir si cambia la clave o el certificado. */
function clavesTA(): string[] {
  const ambientes: Ambiente[] = ["homologacion", "produccion"];
  return ambientes.flatMap((a) => [K.ta(a), ...SERVICIOS_PADRON.map((s) => K.taServicio(a, s))]);
}

export async function estadoArca() {
  const [{ keyPem, csrPem, certPem }, config] = await Promise.all([credenciales(), leerConfig()]);
  const cert: InfoCertificado | null = certPem && keyPem ? validarCertificado(certPem, keyPem) : null;
  return {
    tieneClave: !!keyPem,
    tieneCsr: !!csrPem,
    certificado: cert,
    config,
    listo: !!(keyPem && cert?.ok && !cert.vencido),
  };
}

export async function generarCredenciales(forzar: boolean) {
  const { keyPem } = await credenciales();
  if (keyPem && !forzar) {
    throw new Error("Ya hay una clave generada. Regenerarla invalida el certificado actual: confirmá para continuar.");
  }
  const { keyPem: nuevaKey, csrPem } = generarClaveYCsr();
  await guardarSecreto(K.key, nuevaKey, { generadaAt: new Date().toISOString() });
  await guardarSecreto(K.csr, csrPem);
  // El certificado y los TA anteriores ya no sirven con la clave nueva.
  await prisma.configSecreto.deleteMany({ where: { clave: { in: [K.cert, ...clavesTA()] } } });
  return { csrPem };
}

export async function guardarCertificado(pem: string) {
  const { keyPem } = await credenciales();
  if (!keyPem) throw new Error("Primero generá la clave y el CSR.");
  const info = validarCertificado(pem, keyPem);
  if (!info.ok) return info;
  await guardarSecreto(K.cert, pem.trim(), { hasta: info.hasta });
  await prisma.configSecreto.deleteMany({ where: { clave: { in: clavesTA() } } });
  return info;
}

export async function configurar(ambiente: Ambiente, puntoVenta: number) {
  const actual = await leerConfig();
  await guardarConfig({ ambiente, puntoVenta });
  if (actual.ambiente !== ambiente) {
    await prisma.configSecreto.deleteMany({ where: { clave: K.ta(ambiente) } });
  }
}

export async function probarConexion() {
  const { ambiente, puntoVenta } = await leerConfig();
  const pasos: { paso: string; ok: boolean; detalle: string }[] = [];
  try {
    const d = await feDummy(ambiente);
    pasos.push({ paso: "Servidores WSFE", ok: d.appServer === "OK", detalle: `app ${d.appServer} · db ${d.dbServer} · auth ${d.authServer}` });
  } catch (e) {
    pasos.push({ paso: "Servidores WSFE", ok: false, detalle: msg(e) });
  }
  let ta;
  try {
    ta = await obtenerTA(ambiente);
    pasos.push({ paso: "Autenticación WSAA", ok: true, detalle: `token vigente hasta ${ta.expira}` });
  } catch (e) {
    pasos.push({ paso: "Autenticación WSAA", ok: false, detalle: msg(e) });
  }
  if (ta) {
    for (const t of [TIPOS.A, TIPOS.B]) {
      try {
        const n = await ultimoAutorizado(ambiente, ta, puntoVenta, t.cod);
        pasos.push({ paso: `Último ${t.label} (PV ${puntoVenta})`, ok: true, detalle: `Nº ${n}` });
      } catch (e) {
        pasos.push({ paso: `Último ${t.label} (PV ${puntoVenta})`, ok: false, detalle: msg(e) });
      }
    }
  }
  return { ambiente, pasos, ok: pasos.every((p) => p.ok) };
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Arma la factura de un viaje (sin emitir). */
export async function prepararFactura(viajeId: string) {
  const viaje = await prisma.viaje.findUnique({
    where: { id: viajeId },
    include: {
      clienteRel: { select: { nombre: true, empresa: true, cuit: true, condicionIva: true } },
      facturas: { where: { cae: { not: null } }, select: { id: true, tipo: true, puntoVenta: true, numero: true, cae: true } },
    },
  });
  if (!viaje) throw new Error("Viaje no encontrado");
  const config = await leerConfig();
  const errores: string[] = [];
  if (!viaje.precio || viaje.precio <= 0) errores.push("El viaje no tiene precio cargado.");
  const comp = elegirComprobante(viaje.clienteRel?.condicionIva, viaje.clienteRel?.cuit);
  if (comp.error) errores.push(comp.error);
  if (!viaje.clienteRel) errores.push("El viaje no tiene un cliente vinculado (hace falta para CUIT y condición IVA).");
  const importes = calcularImportes(viaje.precio ?? 0, viaje.precioConIva);
  const hoy = new Date();
  const servicio = viaje.fecha ? viaje.fecha.toISOString().slice(0, 10).replace(/-/g, "") : yyyymmdd(hoy);
  const vtoPago = yyyymmdd(new Date(hoy.getTime() + 30 * 864e5));
  return {
    viaje: { id: viaje.id, origen: viaje.origen, destino: viaje.destino, estado: viaje.estado },
    receptor: {
      razonSocial: (viaje.clienteRel?.empresa?.trim() || viaje.clienteRel?.nombre || viaje.empresa?.trim() || viaje.cliente).slice(0, 200),
      condicion: comp.condicion,
      docTipo: comp.docTipo,
      docNro: comp.docNro,
    },
    comprobante: { tipo: comp.tipo.label, cbteTipo: comp.tipo.cod, condicionIvaReceptor: comp.condicionIvaReceptor },
    importes,
    fechas: { cbte: yyyymmdd(hoy), servDesde: servicio < yyyymmdd(hoy) ? servicio : yyyymmdd(hoy), servHasta: yyyymmdd(hoy), vtoPago },
    ambiente: config.ambiente,
    puntoVenta: config.puntoVenta,
    yaFacturado: viaje.facturas,
    errores,
  };
}

const CANDADO_EMISION = "arca-lock:emision";
const CANDADO_TTL_MS = 2 * 60_000;

/** true si emitir en producción está habilitado por el dueño (variable de entorno en Vercel). */
export function produccionHabilitada(): boolean {
  return process.env.ARCA_PRODUCCION_HABILITADA === "1";
}

/**
 * Candado global de emisión: serializa la numeración y evita que dos pedidos simultáneos
 * (doble click, reintento, otra pestaña) saquen dos CAE para el mismo viaje.
 */
async function conCandado<T>(fn: () => Promise<T>): Promise<T> {
  const viejo = await prisma.configSecreto.findUnique({ where: { clave: CANDADO_EMISION }, select: { updatedAt: true } });
  if (viejo && Date.now() - viejo.updatedAt.getTime() > CANDADO_TTL_MS) {
    await prisma.configSecreto.deleteMany({ where: { clave: CANDADO_EMISION, updatedAt: viejo.updatedAt } });
  }
  try {
    await prisma.configSecreto.create({ data: { clave: CANDADO_EMISION, valor: "-" } });
  } catch {
    throw new Error("Hay otra factura emitiéndose en este momento. Esperá unos segundos y volvé a intentar.");
  }
  try {
    return await fn();
  } finally {
    await prisma.configSecreto.deleteMany({ where: { clave: CANDADO_EMISION } });
  }
}

export async function emitirFactura(viajeId: string, opts: { forzar: boolean }) {
  return conCandado(() => emitirFacturaSinCandado(viajeId, opts));
}

async function emitirFacturaSinCandado(viajeId: string, opts: { forzar: boolean }) {
  const p = await prepararFactura(viajeId);
  if (p.ambiente === "produccion" && !produccionHabilitada()) {
    throw new Error("La emisión en producción no está habilitada (falta ARCA_PRODUCCION_HABILITADA=1 en Vercel).");
  }
  if (p.errores.length) throw new Error(p.errores.join(" "));
  if (p.yaFacturado.length && !opts.forzar) {
    throw new Error("Este viaje ya tiene una factura con CAE. Confirmá explícitamente para emitir otra.");
  }
  const ta = await obtenerTA(p.ambiente);
  const numero = (await ultimoAutorizado(p.ambiente, ta, p.puntoVenta, p.comprobante.cbteTipo)) + 1;
  const r = await solicitarCAE(p.ambiente, ta, {
    ptoVta: p.puntoVenta,
    cbteTipo: p.comprobante.cbteTipo,
    concepto: 2,
    docTipo: p.receptor.docTipo,
    docNro: p.receptor.docNro,
    numero,
    fecha: p.fechas.cbte,
    servDesde: p.fechas.servDesde,
    servHasta: p.fechas.servHasta,
    vtoPago: p.fechas.vtoPago,
    neto: p.importes.neto,
    iva: p.importes.iva,
    total: p.importes.total,
    condicionIvaReceptor: p.comprobante.condicionIvaReceptor,
  });
  const respuesta = { resultado: r.resultado, observaciones: r.observaciones, errores: r.errores } as Prisma.InputJsonObject;
  if (r.resultado !== "A" || !r.cae) {
    const detalle = [...r.errores, ...r.observaciones].map((m) => `${m.code} ${m.msg}`).join("; ");
    throw new Error(`ARCA rechazó el comprobante${detalle ? `: ${detalle}` : ""}`);
  }
  const data = {
    movimiento: "emitida",
    tipo: p.comprobante.tipo,
    puntoVenta: String(p.puntoVenta).padStart(4, "0"),
    numero: String(numero).padStart(8, "0"),
    fecha: deYyyymmdd(p.fechas.cbte)!,
    cuit: p.receptor.docTipo === 80 ? p.receptor.docNro : "",
    razonSocial: p.receptor.razonSocial,
    montoNeto: p.importes.neto,
    iva: p.importes.iva,
    otrosTributos: 0,
    total: p.importes.total,
    cae: r.cae,
    caeVencimiento: deYyyymmdd(r.caeVto),
    arcaAmbiente: p.ambiente,
    arcaRespuesta: respuesta,
    origen: "arca-emision",
    viajeId,
  };
  // CAE ya otorgado: se guarda sí o sí. En ARCA el número es único por tipo y punto de venta, así que
  // si ya hay un registro de ese comprobante (aunque con otro formato de CUIT) se actualiza ese.
  const previa = await prisma.factura.findFirst({
    where: { movimiento: "emitida", tipo: data.tipo, puntoVenta: data.puntoVenta, numero: data.numero },
    select: { id: true },
  });
  const factura = previa
    ? await prisma.factura.update({ where: { id: previa.id }, data })
    : await prisma.factura.upsert({
    where: {
      movimiento_tipo_puntoVenta_numero_cuit: {
        movimiento: "emitida",
        tipo: data.tipo,
        puntoVenta: data.puntoVenta,
        numero: data.numero,
        cuit: data.cuit,
      },
    },
    create: data,
    update: data,
  });
  await prisma.viaje.updateMany({ where: { id: viajeId, estado: { not: "COBRADO" } }, data: { estado: "FACTURADO" } });
  return { factura, observaciones: r.observaciones };
}
