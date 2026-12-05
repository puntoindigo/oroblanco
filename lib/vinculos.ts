// Vinculación automática de comprobantes (EIR, tickets de pesada) con la flota, el personal y los viajes.
// Regla general: si hay ambigüedad (más de un candidato) no se adivina y se devuelve null.
import { prisma } from "./prisma";
import { normalizarPatente } from "./eir";
import { ESTADOS_TRACKING_CERRADO } from "./tracking";

/** Vehículo cuya patente normalizada coincide con la leída. */
export async function vincularVehiculo(patente: string | null | undefined): Promise<string | null> {
  const p = normalizarPatente(patente);
  if (!p || p.length < 5) return null;
  const vehiculos = await prisma.vehiculo.findMany({ select: { id: true, patente: true } });
  const match = vehiculos.filter((v) => normalizarPatente(v.patente) === p);
  return match.length === 1 ? match[0].id : null;
}

function sinTildes(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z ,]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Interpreta "LEZCANO, P" / "LEZCANO PEDRO" / "P. LEZCANO" → { apellido candidato(s), inicial }.
 * Con coma: lo de antes es apellido y lo de después nombre. Sin coma: se prueba cada palabra como apellido.
 */
export function partesNombre(nombre: string): { apellidos: string[]; inicial: string | null; conComa: boolean } {
  const n = sinTildes(nombre);
  if (n.includes(",")) {
    const [ap, nom] = n.split(",").map((x) => x.trim());
    return { apellidos: ap ? [ap] : [], inicial: nom ? nom[0] : null, conComa: true };
  }
  const palabras = n.split(" ").filter((w) => w.length > 1);
  return { apellidos: palabras, inicial: null, conComa: false };
}

/** Empleado activo cuyo apellido (y la inicial del nombre, si se leyó) coincide. */
export async function vincularEmpleado(nombre: string | null | undefined): Promise<string | null> {
  if (!nombre || nombre.trim().length < 3) return null;
  const { apellidos, inicial, conComa } = partesNombre(nombre);
  if (apellidos.length === 0) return null;
  const empleados = await prisma.empleado.findMany({
    where: { activo: true },
    select: { id: true, nombre: true, apellido: true },
  });
  const fichas = empleados.map((e) => {
    // Algunos empleados tienen todo en `nombre` ("Pedro Lezcano"); se toma la última palabra como apellido.
    const ap = sinTildes(e.apellido?.trim() || e.nombre.trim().split(/\s+/).slice(-1)[0] || "");
    const nom = sinTildes(e.apellido?.trim() ? e.nombre : e.nombre.trim().split(/\s+/).slice(0, -1).join(" "));
    return { id: e.id, ap, nom };
  });
  let candidatos = fichas.filter(({ ap, nom }) => {
    if (!ap) return false;
    const apOk = conComa
      ? apellidos[0] === ap || apellidos[0].split(" ")[0] === ap.split(" ")[0]
      : apellidos.includes(ap.split(" ")[0]);
    if (!apOk) return false;
    if (inicial && nom) return nom[0] === inicial;
    return true;
  });
  // Sin coma y con apellido repetido ("TORRES HECTOR DANIEL"): desempatar por el primer nombre.
  if (!conComa && candidatos.length > 1) {
    candidatos = candidatos.filter(({ nom }) => {
      const primero = nom.split(" ")[0];
      return !!primero && apellidos.includes(primero);
    });
  }
  return candidatos.length === 1 ? candidatos[0].id : null;
}

/** Viaje no cerrado con ese contenedor; solo si hay exactamente uno. */
export async function viajeActivoPorContenedor(contenedorNum: string | null | undefined): Promise<string | null> {
  if (!contenedorNum) return null;
  const viajes = await prisma.viaje.findMany({
    where: { contenedorNum, archivado: false, estado: { notIn: [...ESTADOS_TRACKING_CERRADO] } },
    select: { id: true },
    take: 2,
  });
  return viajes.length === 1 ? viajes[0].id : null;
}

/**
 * Viaje no cerrado del vehículo con esa patente cuya fecha está a ±2 días de `fecha`
 * (o sin fecha pero creado en los últimos 7 días). Solo si hay exactamente uno.
 */
export async function viajeActivoPorPatente(patente: string | null | undefined, fecha: Date): Promise<string | null> {
  const vehiculoId = await vincularVehiculo(patente);
  if (!vehiculoId) return null;
  const dia = 24 * 3600_000;
  const viajes = await prisma.viaje.findMany({
    where: {
      vehiculoId,
      archivado: false,
      estado: { notIn: [...ESTADOS_TRACKING_CERRADO] },
      OR: [
        { fecha: { gte: new Date(fecha.getTime() - 2 * dia), lte: new Date(fecha.getTime() + 2 * dia) } },
        { fecha: null, createdAt: { gte: new Date(fecha.getTime() - 7 * dia) } },
      ],
    },
    select: { id: true },
    take: 2,
  });
  return viajes.length === 1 ? viajes[0].id : null;
}

/** Viaje por contenedor y, si no alcanza, por patente + fecha. */
export async function vincularViaje(
  contenedorNum: string | null | undefined,
  patente: string | null | undefined,
  fecha: Date
): Promise<{ viajeId: string | null; via: "contenedor" | "patente" | null }> {
  const porCont = await viajeActivoPorContenedor(contenedorNum);
  if (porCont) return { viajeId: porCont, via: "contenedor" };
  const porPat = await viajeActivoPorPatente(patente, fecha);
  if (porPat) return { viajeId: porPat, via: "patente" };
  return { viajeId: null, via: null };
}
