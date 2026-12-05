import { prisma } from "./prisma";
import { estadoSeguro, SELECT_DOC_SEGURO, TIPOS_SEGURO } from "./documento-vehiculo";
import { artCubre } from "./vencimientos-server";
import {
  cobertura,
  contarResumen,
  esChofer,
  filaVehiculo,
  ordenarPorEstado,
  peorEstado,
  type FilaChofer,
  type FilaVehiculo,
  type ResumenSeguros,
} from "./seguros-calculo";

/**
 * Seguros de la flota: un renglón por vehículo activo (póliza, cuotas y último pago) y, por chofer,
 * la cobertura de ART y de Accidentes Personales (AP). El cálculo vive en lib/seguros-calculo.ts.
 *
 * AP: documentos tipo "seguro_ap". Cubre a un chofer si está cargado a su nombre o si es una nómina
 * que lo nombra por CUIL o apellido y nombre (mismo criterio que la ART en lib/vencimientos-server.ts).
 */
export async function datosSeguros(ahora: Date = new Date()): Promise<{ vehiculos: FilaVehiculo[]; choferes: FilaChofer[] }> {
  const SELECT_COB = { id: true, vencimiento: true, emisor: true, numero: true, empleadoId: true, textoBusqueda: true, notas: true } as const;
  const [vehiculos, empleados, coberturas] = await Promise.all([
    prisma.vehiculo.findMany({
      where: { activo: true },
      select: {
        id: true, patente: true, tipo: true, marca: true, modelo: true, anio: true, ciaSeguro: true, seguroPagoHasta: true,
        documentos: { where: { tipo: { in: TIPOS_SEGURO } }, select: SELECT_DOC_SEGURO },
      },
      orderBy: { patente: "asc" },
    }),
    prisma.empleado.findMany({
      where: { activo: true },
      select: { id: true, nombre: true, apellido: true, cuit: true, categoria: true, vehiculoId: true, acopladoId: true },
      orderBy: [{ apellido: "asc" }, { nombre: "asc" }],
    }),
    prisma.documento.findMany({ where: { tipo: { in: ["art", "seguro_ap"] } }, select: { ...SELECT_COB, tipo: true } }),
  ]);

  const filasV = vehiculos.map((v) => {
    const s = estadoSeguro(v.documentos, v.ciaSeguro, v.seguroPagoHasta, ahora);
    // La póliza que manda es la de vencimiento más lejano (la misma que toma estadoSeguro).
    const pol = v.documentos
      .filter((d) => d.tipo === "seguro_vehiculo" && d.vencimiento)
      .sort((a, b) => b.vencimiento!.getTime() - a.vencimiento!.getTime())[0];
    return filaVehiculo(v, s, pol ? { numero: pol.numero, desde: pol.fecha } : null, ahora);
  });

  const filasC = empleados.filter(esChofer).map((e): FilaChofer => {
    const de = (tipo: string) =>
      coberturas.filter((d) => d.tipo === tipo && (d.empleadoId === e.id || artCubre(d.textoBusqueda ?? d.notas, e)));
    const art = cobertura(de("art"), "art", ahora);
    const ap = cobertura(de("seguro_ap"), "seguro_ap", ahora);
    return {
      id: e.id,
      nombre: `${e.apellido ? `${e.apellido}, ` : ""}${e.nombre}`,
      cuit: e.cuit,
      art,
      ap,
      // AP faltante cuenta como vencido: el chofer está manejando sin seguro.
      estado: peorEstado(art.estado, ap.estado === "sin_datos" ? "vencido" : ap.estado),
    };
  });

  return {
    vehiculos: ordenarPorEstado(filasV, (v) => v.patente),
    choferes: ordenarPorEstado(filasC, (c) => c.nombre),
  };
}

/** Cobertura AP de un empleado (para su ficha). */
export async function apDeEmpleado(e: { id: string; nombre: string; apellido: string | null; cuit: string | null }, ahora: Date = new Date()) {
  const docs = await prisma.documento.findMany({
    where: { tipo: "seguro_ap" },
    select: { id: true, vencimiento: true, emisor: true, numero: true, empleadoId: true, textoBusqueda: true, notas: true },
  });
  return cobertura(docs.filter((d) => d.empleadoId === e.id || artCubre(d.textoBusqueda ?? d.notas, e)), "seguro_ap", ahora);
}

/** Contadores para la home: {vencidos, porVencer, sinDatos} de vehículos y choferes sin AP vigente. */
export async function resumenSeguros(): Promise<ResumenSeguros> {
  const { vehiculos, choferes } = await datosSeguros();
  return contarResumen(vehiculos, choferes);
}
