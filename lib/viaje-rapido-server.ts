import { prisma } from "./prisma";
import { iaFetch, IA_SITE_ID } from "./ia";
import { extraerJSON } from "./eir";
import { tarifaSugerida } from "./tarifas";
import { ErrorValidacion } from "./tarifas-calculo";
import { datosAltaViaje } from "./viajes-alta";
import { TIPOS_CARGA } from "./constants";
import { aplicarFlete } from "./flete-descripcion";
import {
  aplicarDefaults,
  borradoresDesdeIA,
  fechaISOValida,
  formatearCuit,
  hoyArgentina,
  interpretarHeuristico,
  MAX_CANTIDAD,
  nombreEmpleado,
  notasViaje,
  PROVINCIAS_VALIDAS,
  type Borrador,
  type Catalogo,
} from "./viaje-rapido";

export { ErrorValidacion };

/** Clientes, choferes y vehículos para el matching (y como contexto para la IA). */
export async function cargarCatalogo(): Promise<Catalogo> {
  const [clientes, empleados, vehiculos] = await Promise.all([
    prisma.cliente.findMany({ select: { id: true, nombre: true, empresa: true, cuit: true }, orderBy: { nombre: "asc" }, take: 3000 }),
    prisma.empleado.findMany({ select: { id: true, nombre: true, apellido: true, activo: true, vehiculoId: true }, orderBy: { apellido: "asc" } }),
    prisma.vehiculo.findMany({ select: { id: true, patente: true, marca: true, modelo: true, tipo: true, activo: true }, orderBy: { patente: "asc" } }),
  ]);
  return { clientes, empleados, vehiculos };
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function promptIA(texto: string, cat: Catalogo, hoy: string): string {
  const dia = DIAS[new Date(`${hoy}T12:00:00Z`).getUTCDay()];
  const clientes = cat.clientes
    .slice(0, 400)
    .map((c) => `${c.id} | ${c.empresa?.trim() ? `${c.empresa} (${c.nombre})` : c.nombre} | ${c.cuit ? formatearCuit(c.cuit) : "-"}`)
    .join("\n");
  const choferes = cat.empleados
    .filter((e) => e.activo)
    .map((e) => `${e.id} | ${nombreEmpleado(e)}`)
    .join("\n");
  const vehiculos = cat.vehiculos
    .filter((v) => v.activo)
    .map((v) => `${v.id} | ${v.patente} | ${v.tipo} ${v.marca} ${v.modelo}`)
    .join("\n");
  return `Sos el asistente de una empresa argentina de transporte de cargas con base en Rosario (Santa Fe).
El dueño dicta o pega un mensaje de WhatsApp para dar de alta uno o varios viajes. Hoy es ${dia} ${hoy}.
Devolvé SOLO un objeto JSON (sin texto alrededor ni markdown):
{ "viajes": [ {
  "cantidad": número de viajes iguales (p. ej. "3 Fc", "tres viajes" → 3; si no se dice, 1),
  "clienteId": id de la lista de clientes si se reconoce por nombre o CUIT, si no null,
  "cliente": nombre del cliente como se dijo (o null),
  "cuit": CUIT del cliente si se dijo (11 dígitos) o null,
  "origenProvincia": provincia argentina de origen o null si no se dice,
  "origenLocalidad": ciudad/localidad de origen o null,
  "destinoProvincia": provincia argentina de destino (deducila de la localidad: "Río Segundo" → "Córdoba"),
  "destinoLocalidad": ciudad/localidad de destino o null si solo se dijo la provincia,
  "fecha": "YYYY-MM-DD" (resolvé "hoy", "mañana", "el lunes"…; null si no se dice),
  "precio": precio POR VIAJE en pesos como número ("1.400.000" o "un millón cuatrocientos" → 1400000; si dice total, dividilo por la cantidad) o null,
  "precioConIva": true si el precio incluye IVA, false si es "más IVA" o no se dice,
  "empleadoId": id del chofer de la lista si se nombra (por apellido o nombre), si no null,
  "chofer": nombre del chofer como se dijo o null,
  "vehiculoId": id del vehículo si se nombra por patente, si no null,
  "patente": patente si se dijo o null,
  "tipoCarga": una de ${JSON.stringify(TIPOS_CARGA)},
  "tipoContenedor": "20DV" | "40DV" | "40HC" | "20RF" | "40RH" | "HK40" … o null,
  "contenedorNum": número de contenedor (4 letras + 7 dígitos) o null,
  "notas": cualquier otro dato útil en una línea, o null
} ] }
Si el mensaje pide viajes distintos (destinos, fechas o precios distintos), devolvé un elemento por cada grupo.
No inventes: usá null cuando un dato no esté.

CLIENTES (id | nombre | CUIT):
${clientes || "(ninguno)"}

CHOFERES (id | apellido, nombre):
${choferes || "(ninguno)"}

VEHÍCULOS (id | patente | tipo marca modelo):
${vehiculos || "(ninguno)"}

MENSAJE:
"""${texto.slice(0, 2000)}"""`;
}

/** Llama al gateway IA (texto → JSON). Lanza si no está configurada o falla. */
async function consultarIA(texto: string, cat: Catalogo, hoy: string): Promise<Record<string, unknown> | null> {
  const res = await iaFetch(
    "/api/v1/generate",
    { prompt: promptIA(texto, cat, hoy), maxTokens: 1500, site_id: `${IA_SITE_ID}-viaje-rapido` },
    30_000
  );
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`Gateway IA ${res.status}: ${String(data.error ?? "error")}`);
  const raw = [data.text, data.output, data.content, data.response].find((x) => typeof x === "string") as string | undefined;
  return raw ? extraerJSON(raw) : null;
}

const lugarConsulta = (provincia: string | null, localidad: string | null) => [localidad, provincia].filter(Boolean).join(" ");

/** Precio sugerido por el tarifario si el pedido no dijo precio. */
async function conTarifa(b: Borrador): Promise<Borrador> {
  if (b.precio != null || !b.origen || !b.destino) return b;
  const fecha = b.fecha ? new Date(`${b.fecha}T12:00:00-03:00`) : new Date();
  const t = await tarifaSugerida(
    lugarConsulta(b.origen, b.origenLocalidad),
    lugarConsulta(b.destino, b.destinoLocalidad),
    b.tipoContenedor,
    b.tipoCarga,
    fecha
  ).catch(() => null);
  if (!t) return b;
  return { ...b, precio: t.precio, precioConIva: t.precioConIva, precioFuente: "tarifa" };
}

export type ResultadoInterpretar = {
  borradores: Borrador[];
  fuente: "ia" | "heuristica";
  aviso: string | null;
};

/**
 * Texto (dictado o pegado) → borradores de viaje. Usa la IA si está configurada y siempre corre el
 * parser heurístico, que valida/corrige a la IA (CUIT, patente, apellido) o la reemplaza si falla.
 */
export async function interpretarPedido(texto: string): Promise<ResultadoInterpretar> {
  const hoy = hoyArgentina();
  const cat = await cargarCatalogo();
  const base = interpretarHeuristico(texto, cat, hoy);
  let borradores: Borrador[] = [base];
  let fuente: ResultadoInterpretar["fuente"] = "heuristica";
  let aviso: string | null = null;
  try {
    const j = await consultarIA(texto, cat, hoy);
    const desdeIA = j ? borradoresDesdeIA(j, cat, base, hoy) : [];
    if (desdeIA.length) {
      borradores = desdeIA;
      fuente = "ia";
    } else {
      aviso = "La IA no entendió el pedido: se usó el lector básico.";
    }
  } catch (e) {
    aviso = String(e).includes("no configurada")
      ? "IA no configurada: se usó el lector básico."
      : "La IA no respondió: se usó el lector básico.";
  }
  // "Flete a X" / "Flete desde X" / "Flete local" (regla del dueño, lib/flete-descripcion.ts). Solo si el
  // pedido es de un grupo: con varios destinos distintos manda lo interpretado por grupo.
  if (borradores.length === 1) borradores = [aplicarFlete(borradores[0], texto)];
  borradores = await Promise.all(borradores.map((b) => conTarifa(aplicarDefaults(b, cat))));
  return { borradores, fuente, aviso };
}

// ─── Crear ───────────────────────────────────────────────────────────────────

const MAX_TOTAL = 50;

type Creado = { id: string; numero: number; trackingToken: string | null; cliente: string; destino: string; fecha: Date | null };

function texto(v: unknown, campo: string, max: number): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string") throw new ErrorValidacion(`${campo} inválido`);
  const s = v.trim();
  if (s.length > max) throw new ErrorValidacion(`${campo} supera ${max} caracteres`);
  return s || null;
}

/**
 * Valida los borradores confirmados y crea los viajes (cantidad × borrador) en una transacción,
 * con la misma construcción de datos que el alta normal (`datosAltaViaje`). Estado PENDIENTE.
 */
export async function crearDesdeBorradores(body: unknown): Promise<Creado[]> {
  if (!body || typeof body !== "object") throw new ErrorValidacion("Datos inválidos");
  const { borradores, texto: pedido } = body as { borradores?: unknown; texto?: unknown };
  if (!Array.isArray(borradores) || borradores.length === 0) throw new ErrorValidacion("No hay viajes para crear");
  if (borradores.length > 10) throw new ErrorValidacion("Demasiados borradores");
  const textoPedido = typeof pedido === "string" ? pedido.slice(0, 2000) : null;

  const datos: ReturnType<typeof datosAltaViaje>[] = [];
  for (const [i, raw] of borradores.entries()) {
    if (!raw || typeof raw !== "object") throw new ErrorValidacion("Borrador inválido");
    const b = raw as Record<string, unknown>;
    const n = borradores.length > 1 ? ` (viaje ${i + 1})` : "";

    const cantidad = Number(b.cantidad ?? 1);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANTIDAD) throw new ErrorValidacion(`Cantidad inválida${n}`);

    let cliente = texto(b.cliente, "Cliente", 200);
    const clienteId = texto(b.clienteId, "Cliente", 60);
    if (clienteId) {
      const c = await prisma.cliente.findUnique({ where: { id: clienteId }, select: { nombre: true, empresa: true } });
      if (!c) throw new ErrorValidacion(`El cliente elegido no existe${n}`);
      cliente = c.empresa?.trim() || c.nombre;
    }
    if (!cliente) throw new ErrorValidacion(`Falta el cliente${n}`);

    const origen = texto(b.origen, "Origen", 60);
    const destino = texto(b.destino, "Destino", 60);
    if (!origen || !PROVINCIAS_VALIDAS.includes(origen)) throw new ErrorValidacion(`Falta la provincia de origen${n}`);
    if (!destino || !PROVINCIAS_VALIDAS.includes(destino)) throw new ErrorValidacion(`Falta la provincia de destino${n}`);

    const fecha = texto(b.fecha, "Fecha", 10);
    if (fecha && !fechaISOValida(fecha)) throw new ErrorValidacion(`Fecha inválida${n}`);

    let precio: number | null = null;
    if (b.precio !== undefined && b.precio !== null && b.precio !== "") {
      precio = Number(b.precio);
      if (!Number.isFinite(precio) || precio <= 0 || precio >= 1e10) throw new ErrorValidacion(`Precio inválido${n}`);
    }

    const empleadoId = texto(b.empleadoId, "Chofer", 60);
    if (empleadoId && !(await prisma.empleado.findUnique({ where: { id: empleadoId }, select: { id: true } }))) {
      throw new ErrorValidacion(`El chofer elegido no existe${n}`);
    }
    const vehiculoId = texto(b.vehiculoId, "Vehículo", 60);
    if (vehiculoId && !(await prisma.vehiculo.findUnique({ where: { id: vehiculoId }, select: { id: true } }))) {
      throw new ErrorValidacion(`El vehículo elegido no existe${n}`);
    }

    const tipoCarga = texto(b.tipoCarga, "Tipo de carga", 60) ?? "Carga General";
    if (!TIPOS_CARGA.includes(tipoCarga)) throw new ErrorValidacion(`Tipo de carga inválido${n}`);
    const tipoContenedor = texto(b.tipoContenedor, "Tipo de contenedor", 10);
    const contenedorNum = texto(b.contenedorNum, "Nro. de contenedor", 20);
    if (contenedorNum && cantidad > 1) throw new ErrorValidacion(`Un nro. de contenedor va en un solo viaje${n}`);

    const notas = notasViaje(
      {
        origenLocalidad: texto(b.origenLocalidad, "Localidad de origen", 80),
        destinoLocalidad: texto(b.destinoLocalidad, "Localidad de destino", 80),
        notas: texto(b.notas, "Notas", 500),
      },
      textoPedido
    );

    for (let k = 0; k < cantidad; k++) {
      datos.push(
        datosAltaViaje({
          estado: "PENDIENTE",
          fecha,
          origen,
          destino,
          tipoCarga,
          cliente,
          clienteId,
          precio,
          precioConIva: b.precioConIva === true,
          notas,
          vehiculoId,
          empleadoId,
          tipoContenedor,
          contenedorNum,
        })
      );
    }
    if (datos.length > MAX_TOTAL) throw new ErrorValidacion(`Máximo ${MAX_TOTAL} viajes por vez`);
  }

  return prisma.$transaction(
    datos.map((d) =>
      prisma.viaje.create({ data: d, select: { id: true, numero: true, trackingToken: true, cliente: true, destino: true, fecha: true } })
    )
  );
}
