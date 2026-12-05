// Asistente de consulta: ejecuta la herramienta elegida con funciones de SOLO LECTURA (solo servidor).
// La elección (IA o palabras clave), la validación y las plantillas están en lib/consulta.ts.
import type { EstadoViaje, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { iaFetch, IA_SITE_ID } from "./ia";
import { extraerJSON } from "./eir";
import { clienteLabel } from "./utils";
import { facturasDelMes, resumenMensual } from "./reportes";
import { facturadoMes, gastosPorCategoria, mesActual, parseMes, r2, rangoMes, type Mes } from "./reportes-calculo";
import { listarCuentas } from "./cuenta-corriente";
import { viajesPorFacturar } from "./facturar";
import { resumenVencimientos } from "./vencimientos-server";
import { TIPOS_DOCUMENTO } from "./vencimientos";
import { datosSeguros } from "./seguros";
import { apVigente, ESTADO_PLANILLA_LABEL } from "./seguros-calculo";
import { NO_ARCHIVADO } from "./viajes-archivo";
import {
  armarRespuesta,
  DIAS_DEFAULT,
  esHerramientaPlata,
  respuestaSinAccesoPlata,
  eleccionDesdeIA,
  ESTADOS_VIAJE_REAL,
  promptConsulta,
  rutearPorPalabras,
  type Datos,
  type Eleccion,
  type Respuesta,
} from "./consulta";

type Catalogo = {
  choferes: string[];
  clientes: string[];
  choferIds: Map<string, string[]>;
  clienteIds: Map<string, string[]>;
};

const agregar = (m: Map<string, string[]>, k: string, id: string) => m.set(k, [...(m.get(k) ?? []), id]);

async function cargarCatalogo(): Promise<Catalogo> {
  const [empleados, clientes] = await Promise.all([
    prisma.empleado.findMany({ select: { id: true, nombre: true, apellido: true }, orderBy: [{ activo: "desc" }, { apellido: "asc" }] }),
    prisma.cliente.findMany({ select: { id: true, nombre: true, empresa: true }, orderBy: { nombre: "asc" }, take: 3000 }),
  ]);
  const choferIds = new Map<string, string[]>();
  for (const e of empleados) agregar(choferIds, [e.nombre, e.apellido].filter(Boolean).join(" ").trim() || e.id, e.id);
  const clienteIds = new Map<string, string[]>();
  for (const c of clientes) agregar(clienteIds, clienteLabel(c).trim() || c.id, c.id);
  return { choferes: [...choferIds.keys()], clientes: [...clienteIds.keys()], choferIds, clienteIds };
}

/** Pide a la IA que elija la herramienta. Lanza si no está configurada o falla. */
async function elegirConIA(pregunta: string, cat: Catalogo, ahora: Date): Promise<Eleccion | null> {
  const res = await iaFetch(
    "/api/v1/generate",
    { prompt: promptConsulta(pregunta, cat, ahora), maxTokens: 300, site_id: `${IA_SITE_ID}-consulta` },
    20_000
  );
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`Gateway IA ${res.status}: ${String(data.error ?? "error")}`);
  const raw = [data.text, data.output, data.content, data.response].find((x) => typeof x === "string") as string | undefined;
  return eleccionDesdeIA(raw ? extraerJSON(raw) : null, cat);
}

/** Viajes del mes: por fecha del viaje, o por fecha de alta si no tiene fecha (mismo criterio que Reportes). */
function whereViajesMes(mes: Mes): Prisma.ViajeWhereInput {
  const r = rangoMes(mes);
  return { OR: [{ fecha: r }, { fecha: null, createdAt: r }] };
}

async function contarPorEstado(where: Prisma.ViajeWhereInput, estados: readonly EstadoViaje[]) {
  // Sin archivados (lib/viajes-archivo.ts): no son viajes reales.
  const g = await prisma.viaje.groupBy({ by: ["estado"], where: { AND: [where, NO_ARCHIVADO, { estado: { in: [...estados] } }] }, _count: { _all: true } });
  const porEstado = estados.map((estado) => ({ estado: estado as string, cantidad: g.find((x) => x.estado === estado)?._count._all ?? 0 }));
  return { total: porEstado.reduce((s, e) => s + e.cantidad, 0), porEstado };
}

/** Ejecuta la herramienta (solo lecturas) y devuelve los datos exactos para la plantilla. */
export async function ejecutar(e: Eleccion, cat: Catalogo, ahora = new Date()): Promise<Datos> {
  const mes = parseMes(e.mes) ?? mesActual(ahora);
  switch (e.herramienta) {
    case "facturado":
      return { herramienta: "facturado", mes, ...facturadoMes(await facturasDelMes(mes, "emitida")) };
    case "cobrado": {
      const a = await prisma.pago.aggregate({ where: { fecha: rangoMes(mes) }, _sum: { monto: true }, _count: { _all: true } });
      return { herramienta: "cobrado", mes, total: r2(a._sum.monto ?? 0), cantidad: a._count._all };
    }
    case "gastos": {
      const gastos = await prisma.gasto.findMany({ where: { fecha: rangoMes(mes) }, select: { tipo: true, monto: true } });
      return { herramienta: "gastos", mes, total: r2(gastos.reduce((s, g) => s + g.monto, 0)), porCategoria: gastosPorCategoria(gastos) };
    }
    case "ganancia": {
      const r = await resumenMensual(mes, ahora);
      return {
        herramienta: "ganancia", mes, facturadoNeto: r.facturado.neto, egresos: r.margen.egresos, margen: r.margen.margen, margenPct: r.margen.margenPct,
      };
    }
    case "deudores": {
      const { filas, totales } = await listarCuentas(ahora);
      const ids = e.cliente ? new Set(cat.clienteIds.get(e.cliente) ?? []) : null;
      const mas30 = (t: (typeof filas)[number]["tramos"]) => r2(t["31-60"] + t["61-90"] + t["+90"]);
      const sel = ids ? filas.filter((f) => ids.has(f.clienteId)) : filas;
      return {
        herramienta: "deudores",
        cliente: e.cliente,
        total: r2(ids ? sel.reduce((s, f) => s + f.saldo, 0) : totales.saldo),
        vencidoMas30: mas30(totales.tramos),
        filas: sel.map((f) => ({ clienteId: f.clienteId, cliente: f.cliente, saldo: f.saldo, mas30: mas30(f.tramos) })),
      };
    }
    case "por_facturar": {
      const viajes = await viajesPorFacturar(false, ahora);
      const porCliente = new Map<string, { cliente: string; viajes: number; monto: number }>();
      for (const v of viajes) {
        const c = porCliente.get(v.clienteNombre) ?? { cliente: v.clienteNombre, viajes: 0, monto: 0 };
        c.viajes++;
        c.monto = r2(c.monto + (v.precio ?? 0));
        porCliente.set(v.clienteNombre, c);
      }
      return {
        herramienta: "por_facturar",
        viajes: viajes.length,
        monto: r2(viajes.reduce((s, v) => s + (v.precio ?? 0), 0)),
        sinPrecio: viajes.filter((v) => !v.precio).length,
        porCliente: [...porCliente.values()].sort((a, b) => b.monto - a.monto || b.viajes - a.viajes),
      };
    }
    case "vencimientos": {
      const dias = e.dias ?? DIAS_DEFAULT;
      const r = await resumenVencimientos();
      const items = [...r.choferes, ...r.vehiculos, r.empresa]
        .flatMap((g) =>
          g.items
            .filter((i) => i.dias != null && i.dias <= dias)
            .map((i) => ({
              quien: g.entidad === "vehiculo" ? g.nombre.split(" · ")[0] : g.nombre,
              que: i.label ?? TIPOS_DOCUMENTO[i.tipo]?.label ?? i.nombre,
              dias: i.dias,
              href: g.href ?? i.href ?? null,
            }))
        )
        .sort((a, b) => (a.dias ?? 0) - (b.dias ?? 0));
      return { herramienta: "vencimientos", dias, items };
    }
    case "seguros": {
      const { vehiculos, choferes } = await datosSeguros(ahora);
      const malos = vehiculos.filter((v) => v.estado === "vencido" || v.estado === "por_vencer");
      const sinAP = choferes.filter((c) => !apVigente(c.ap));
      return {
        herramienta: "seguros",
        vencidos: vehiculos.filter((v) => v.estado === "vencido").length,
        porVencer: vehiculos.filter((v) => v.estado === "por_vencer").length,
        sinDatos: vehiculos.filter((v) => v.estado === "sin_datos").length,
        choferesSinAP: sinAP.length,
        detalle: [
          ...malos.map((v) => ({ quien: v.patente, que: v.detalle || ESTADO_PLANILLA_LABEL[v.estado] })),
          ...sinAP.map((c) => ({ quien: c.nombre, que: `Accidentes personales: ${ESTADO_PLANILLA_LABEL[c.ap.estado].toLowerCase()}` })),
        ],
      };
    }
    case "viajes": {
      const filtros: Prisma.ViajeWhereInput[] = [whereViajesMes(mes)];
      if (e.chofer) filtros.push({ empleadoId: { in: cat.choferIds.get(e.chofer) ?? [] } });
      if (e.cliente) filtros.push({ clienteId: { in: cat.clienteIds.get(e.cliente) ?? [] } });
      const c = await contarPorEstado({ AND: filtros }, ESTADOS_VIAJE_REAL);
      return { herramienta: "viajes", mes, chofer: e.chofer, cliente: e.cliente, ...c };
    }
    case "en_curso":
      return { herramienta: "en_curso", ...(await contarPorEstado({}, ["PENDIENTE", "EN_CURSO", "EN_TPR"])) };
  }
}

export type ResultadoConsulta = {
  respuesta: Respuesta | null;
  fuente: "ia" | "palabras";
  eleccion: Eleccion | null;
  aviso: string | null;
};

/**
 * Pregunta → respuesta. Con IA configurada, la IA elige herramienta y parámetros (validados contra la lista
 * cerrada); si no está o falla, se usa el ruteo por palabras clave. Los números siempre salen de la base.
 */
export async function responderConsulta(
  pregunta: string,
  ahora = new Date(),
  { verPlata = false }: { verPlata?: boolean } = {}
): Promise<ResultadoConsulta> {
  const cat = await cargarCatalogo();
  const porPalabras = rutearPorPalabras(pregunta, cat, ahora);
  let eleccion: Eleccion | null = null;
  let fuente: ResultadoConsulta["fuente"] = "palabras";
  let aviso: string | null = null;
  try {
    eleccion = await elegirConIA(pregunta, cat, ahora);
    if (eleccion) fuente = "ia";
  } catch (e) {
    if (!String(e).includes("no configurada")) aviso = "La IA no respondió: se usó el lector básico.";
  }
  eleccion ??= porPalabras;
  if (!eleccion) return { respuesta: null, fuente, eleccion: null, aviso };
  // Montos solo con acceso a Plata (lib/permisos.ts): no se consulta la base.
  if (!verPlata && esHerramientaPlata(eleccion.herramienta)) {
    return { respuesta: respuestaSinAccesoPlata(eleccion.herramienta), fuente, eleccion, aviso };
  }
  return { respuesta: armarRespuesta(await ejecutar(eleccion, cat, ahora)), fuente, eleccion, aviso };
}

