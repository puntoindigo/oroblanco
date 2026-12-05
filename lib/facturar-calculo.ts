// Lógica pura de "Por facturar" (sin Prisma ni red): provincia de origen, importes, agrupado por cliente,
// texto del pedido a la contadora, planilla CSV y lectura del nombre de archivo de ARCA.
// Se testea con: npx tsx scripts/test-facturar.mts
import { calcularImportes, elegirComprobante, r2 } from "./arca/factura";
import { armarCsv, fechaCsv } from "./reportes-calculo";
import { normalizarTexto } from "./tarifas-calculo";
import { PROVINCIAS } from "./constants";
import { formatNumeroViaje } from "./viaje-numero";

// ── Provincia de origen (Convenio Multilateral) ─────────────────────────────

/** Localidades/terminales frecuentes → provincia. Claves ya normalizadas (normalizarTexto). */
const LOCALIDADES: Record<string, string> = {
  rosario: "Santa Fe",
  tpr: "Santa Fe",
  "san lorenzo": "Santa Fe",
  "puerto san martin": "Santa Fe",
  "villa constitucion": "Santa Fe",
  "villa gobernador galvez": "Santa Fe",
  "timbues": "Santa Fe",
  "arroyo seco": "Santa Fe",
  "funes": "Santa Fe",
  "rafaela": "Santa Fe",
  "venado tuerto": "Santa Fe",
  "reconquista": "Santa Fe",
  caba: "Ciudad Autónoma de Buenos Aires",
  "capital federal": "Ciudad Autónoma de Buenos Aires",
  "puerto madero": "Ciudad Autónoma de Buenos Aires",
  "puerto nuevo": "Ciudad Autónoma de Buenos Aires",
  "puerto de buenos aires": "Ciudad Autónoma de Buenos Aires",
  exolgan: "Buenos Aires",
  "dock sud": "Buenos Aires",
  zarate: "Buenos Aires",
  campana: "Buenos Aires",
  "san nicolas": "Buenos Aires",
  "ramallo": "Buenos Aires",
  "bahia blanca": "Buenos Aires",
  "mar del plata": "Buenos Aires",
  "la plata": "Buenos Aires",
  "pergamino": "Buenos Aires",
  "san pedro": "Buenos Aires",
  "villa maria": "Córdoba",
  "rio cuarto": "Córdoba",
  "san francisco": "Córdoba",
  "marcos juarez": "Córdoba",
  parana: "Entre Ríos",
  "concepcion del uruguay": "Entre Ríos",
  gualeguaychu: "Entre Ríos",
  "san miguel de tucuman": "Tucumán",
  resistencia: "Chaco",
  posadas: "Misiones",
  "santa rosa": "La Pampa",
  "comodoro rivadavia": "Chubut",
  "puerto madryn": "Chubut",
  ushuaia: "Tierra del Fuego",
};

const PROVINCIAS_ARG = PROVINCIAS.filter((p) => !p.startsWith("—"));

/**
 * Provincia de un origen/destino cargado como texto libre. El formulario guarda la provincia tal cual;
 * los pedidos rápidos pueden traer una ciudad ("Rosario", "Puerto Rosario (TPR)"). Si no se reconoce,
 * devuelve el texto original (la contadora lo ve igual).
 */
export function provinciaDe(lugar: string | null | undefined): string {
  const original = (lugar ?? "").trim();
  const t = normalizarTexto(original);
  if (!t) return "";
  // 1) Provincia exacta o mencionada ("Córdoba", "Rosario, Santa Fe"). CABA antes que Buenos Aires.
  const porLargo = [...PROVINCIAS_ARG].sort((a, b) => b.length - a.length);
  for (const p of porLargo) if (t === normalizarTexto(p)) return p;
  for (const [loc, prov] of Object.entries(LOCALIDADES)) {
    if (new RegExp(`(^| )${loc}( |$)`).test(t)) return prov;
  }
  for (const p of porLargo) if (new RegExp(`(^| )${normalizarTexto(p)}( |$)`).test(t)) return p;
  if (/(^| )(bs as|bsas|pba|gba)( |$)/.test(t)) return "Buenos Aires";
  if (/(^| )(sta fe|stafe)( |$)/.test(t)) return "Santa Fe";
  if (/(^| )(cba|cordoba)( |$)/.test(t)) return "Córdoba";
  return original;
}

// ── Viajes y agrupado ───────────────────────────────────────────────────────

/** Viaje "por facturar" tal como lo arma lib/facturar.ts (fechas ISO, serializable al cliente). */
export type ViajeFacturable = {
  id: string;
  numero: number; // Viaje.numero → "V-0012" (distingue viajes iguales: mismo cliente, ruta e importe)
  estado: string;
  fecha: string; // ISO; viaje.fecha o, si no tiene, la fecha de alta
  origen: string;
  destino: string;
  contenedor: string | null;
  precio: number | null;
  precioConIva: boolean;
  clienteId: string | null;
  clienteNombre: string; // razón social a mostrar
  cuit: string | null; // solo dígitos
  condicionIva: string | null;
};

export type FilaFacturar = ViajeFacturable & {
  provinciaOrigen: string;
  neto: number;
  iva: number;
  total: number;
  sinPrecio: boolean;
};

export type GrupoCliente = {
  clave: string;
  razonSocial: string;
  cuit: string | null;
  condicionIva: string | null;
  tipoSugerido: string; // "FAC A" | "FAC B"
  viajes: FilaFacturar[];
  neto: number;
  iva: number;
  total: number;
};

/** Neto/IVA/total de un viaje (0 si no tiene precio). */
export function importesViaje(precio: number | null, precioConIva: boolean) {
  return !precio || precio <= 0 ? { neto: 0, iva: 0, total: 0 } : calcularImportes(precio, precioConIva);
}

export function filaFacturar(v: ViajeFacturable): FilaFacturar {
  const sinPrecio = !v.precio || v.precio <= 0;
  return { ...v, provinciaOrigen: provinciaDe(v.origen), ...importesViaje(v.precio, v.precioConIva), sinPrecio };
}

/** Total con IVA de varios viajes, con el mismo cálculo por fila que filaFacturar() + sumar(). */
export function totalPorFacturar(viajes: { precio: number | null; precioConIva: boolean }[]): number {
  return sumar(viajes.map((v) => importesViaje(v.precio, v.precioConIva))).total;
}

export function sumar(filas: { neto: number; iva: number; total: number }[]) {
  return {
    neto: r2(filas.reduce((s, f) => s + f.neto, 0)),
    iva: r2(filas.reduce((s, f) => s + f.iva, 0)),
    total: r2(filas.reduce((s, f) => s + f.total, 0)),
  };
}

/** Clave del cliente: CUIT si tiene (11 dígitos), si no el cliente vinculado, si no el nombre. */
export function claveCliente(v: Pick<ViajeFacturable, "cuit" | "clienteId" | "clienteNombre">): string {
  if (v.cuit && v.cuit.length === 11) return `cuit:${v.cuit}`;
  if (v.clienteId) return `id:${v.clienteId}`;
  return `nombre:${normalizarTexto(v.clienteNombre)}`;
}

/** Agrupa por cliente (CUIT), viajes por fecha ascendente; clientes por total descendente. */
export function agruparPorCliente(viajes: ViajeFacturable[]): GrupoCliente[] {
  const grupos = new Map<string, FilaFacturar[]>();
  for (const v of viajes) {
    const k = claveCliente(v);
    const lista = grupos.get(k) ?? [];
    lista.push(filaFacturar(v));
    grupos.set(k, lista);
  }
  return [...grupos.entries()]
    .map(([clave, filas]) => {
      filas.sort((a, b) => a.fecha.localeCompare(b.fecha));
      const conCuit = filas.find((f) => f.cuit) ?? filas[0];
      const cond = filas.find((f) => f.condicionIva)?.condicionIva ?? null;
      return {
        clave,
        razonSocial: conCuit.clienteNombre,
        cuit: conCuit.cuit,
        condicionIva: cond,
        tipoSugerido: elegirComprobante(cond, conCuit.cuit).tipo.label,
        viajes: filas,
        ...sumar(filas),
      };
    })
    .sort((a, b) => b.total - a.total || a.razonSocial.localeCompare(b.razonSocial));
}

// ── Formatos ────────────────────────────────────────────────────────────────

/** $ 1.400.000,00 */
export function pesos(n: number): string {
  return `$ ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** 30-71818840-3 */
export function cuitConGuiones(cuit: string | null | undefined): string {
  const d = (cuit ?? "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : d;
}

/** dd/mm/aaaa de un ISO guardado como día 00:00 UTC. */
export function fechaDia(iso: string): string {
  return fechaCsv(new Date(iso));
}

/** Texto para pegar en WhatsApp a la contadora con los viajes elegidos de un cliente. */
export function textoPedido(g: Pick<GrupoCliente, "razonSocial" | "cuit" | "tipoSugerido">, filas: FilaFacturar[]): string {
  const tot = sumar(filas);
  const lineas = [
    `Hola! Necesito ${filas.length === 1 ? "una factura" : `factura por ${filas.length} viajes`} (${g.tipoSugerido.replace("FAC", "Factura")}):`,
    `Cliente: ${g.razonSocial}`,
    `CUIT: ${g.cuit ? cuitConGuiones(g.cuit) : "(sin CUIT cargado)"}`,
    "",
    ...filas.map((f, i) => {
      const imp = f.sinPrecio ? "importe a confirmar" : `${pesos(f.neto)} + IVA ${pesos(f.iva)} = ${pesos(f.total)}`;
      return `${i + 1}) Viaje ${formatNumeroViaje(f.numero)} · ${fechaDia(f.fecha)} · Origen: ${f.provinciaOrigen || "-"} → ${f.destino}${f.contenedor ? ` · Cont. ${f.contenedor}` : ""} · ${imp}`;
    }),
    "",
    `Total: neto ${pesos(tot.neto)} + IVA ${pesos(tot.iva)} = ${pesos(tot.total)}`,
    ...(viajesMismoImporte(filas) > 1 ? ["Son viajes distintos aunque tengan el mismo importe (no están repetidos)."] : []),
    "Concepto: servicio de flete. Gracias!",
  ];
  return lineas.join("\n");
}

/**
 * Viajes elegidos que comparten importe (p.ej. varios "Flete local" del mismo monto). Es normal: son viajes
 * distintos (cada uno con su número V-…), NO duplicados. Devuelve cuántos viajes repiten un importe.
 */
export function viajesMismoImporte(filas: Pick<FilaFacturar, "total" | "sinPrecio">[]): number {
  const n = new Map<number, number>();
  for (const f of filas) if (!f.sinPrecio) n.set(f.total, (n.get(f.total) ?? 0) + 1);
  return [...n.values()].filter((c) => c > 1).reduce((s, c) => s + c, 0);
}

/** Aviso neutro para viajes/facturas del mismo cliente e importe: aclara que no son duplicados. */
export function avisoMismoImporte(cantidad: number): string | null {
  return cantidad > 1
    ? `${cantidad} viajes con el mismo importe: es normal (cada uno tiene su número), no son duplicados.`
    : null;
}

export const COLUMNAS_PLANILLA = ["Fecha", "Viaje", "Cliente", "CUIT", "Origen (provincia)", "Destino", "Neto", "IVA", "Total"];

/** CSV (separador `;`, BOM, abre directo en Excel) para la contadora — Convenio Multilateral. */
export function csvPlanilla(g: Pick<GrupoCliente, "razonSocial" | "cuit">, filas: FilaFacturar[]): string {
  const tot = sumar(filas);
  return armarCsv(COLUMNAS_PLANILLA, [
    ...filas.map((f) => [fechaDia(f.fecha), formatNumeroViaje(f.numero), g.razonSocial, cuitConGuiones(g.cuit), f.provinciaOrigen, f.destino, f.neto, f.iva, f.total]),
    ["", "", "TOTAL", "", "", "", tot.neto, tot.iva, tot.total],
  ]);
}

export function nombrePlanilla(g: Pick<GrupoCliente, "razonSocial">, hoy = new Date()): string {
  const base = normalizarTexto(g.razonSocial).replace(/ /g, "-").slice(0, 40) || "cliente";
  return `por-facturar-${base}-${hoy.toISOString().slice(0, 10)}.csv`;
}

// ── Revalidación al guardar una factura manual ──────────────────────────────

export type ViajeAFacturar = {
  id: string;
  /** Ids de facturas EMITIDAS ya vinculadas (por Factura.viajeId o por FacturaViaje). */
  facturasEmitidas: string[];
  /** CUIT del cliente del viaje (ficha), si se conoce. */
  cuitCliente: string | null;
};

/**
 * Chequeo del servidor antes de vincular una factura a viajes: ninguno puede tener ya OTRA factura emitida
 * (la `previaId` es la misma que se está completando) y el CUIT del comprobante tiene que coincidir con el
 * del cliente de cada viaje cuando ambos se conocen. Devuelve el mensaje de error o null.
 */
export function conflictoFacturar(viajes: ViajeAFacturar[], previaId: string | null, cuitFactura: string): string | null {
  const otra = viajes.find((v) => v.facturasEmitidas.some((f) => f !== previaId));
  if (otra) return "Algún viaje ya tiene otra factura cargada. Recargá la página.";
  const cuit = cuitFactura.replace(/\D/g, "");
  if (cuit) {
    const distinto = viajes.find((v) => {
      const c = (v.cuitCliente ?? "").replace(/\D/g, "");
      return c.length === 11 && c !== cuit;
    });
    if (distinto) return "El CUIT de la factura no coincide con el del cliente de algún viaje.";
  }
  return null;
}

/** Estado al que pasan los viajes: si la factura (ya cargada) está cobrada, COBRADO; si no, FACTURADO. */
export function estadoViajesFacturados(estadoFactura: string | null | undefined): "FACTURADO" | "COBRADO" {
  return estadoFactura === "cobrada" ? "COBRADO" : "FACTURADO";
}
