import { prisma } from "./prisma";
import { estadoVencimiento, OBLIGATORIOS, textoDias, TIPOS_DOCUMENTO, type EstadoVto } from "./vencimientos";
import { hrefVehiculo } from "./vehiculo-url";
import { ESTADOS_TPR } from "./constants";
import { estadoSeguro } from "./documento-vehiculo";
import { ultimoSyncDocux, type DocumentoDocux } from "./docux";

const DOCUX_URL = "https://docs.tpr.com.ar/gestion-documentacion";

export type ItemVencimiento = {
  documentoId: string | null; // null = falta cargar
  tipo: string;
  nombre: string;
  vencimiento: Date | null;
  estado: EstadoVto | "falta";
  dias: number | null;
  url: string | null;
  label?: string; // para ítems que no son un tipo de documento (p. ej. "Habilitación TPR")
  nota?: string; // detalle en lugar de la fecha
  href?: string; // a dónde lleva "Cargar / Resolver"
  etiqueta?: string; // texto de la pastilla en lugar del estado genérico (p. ej. "Pendiente en TPR")
};

export type GrupoVencimiento = {
  entidad: "chofer" | "vehiculo" | "empresa";
  id: string;
  nombre: string;
  /** Link a la ficha (vehículos: por patente). */
  href?: string;
  items: ItemVencimiento[];
  vencidos: number;
  porVencer: number;
  faltan: number;
};

/** Se queda con el documento más nuevo por (tipo, entidad): uno renovado tapa al viejo. */
function ultimosPorTipo<T extends { tipo: string; vencimiento: Date | null; createdAt: Date }>(docs: T[]): T[] {
  const porTipo = new Map<string, T>();
  for (const d of docs) {
    const prev = porTipo.get(d.tipo);
    const vd = d.vencimiento?.getTime() ?? 0;
    const vp = prev?.vencimiento?.getTime() ?? 0;
    if (!prev || vd > vp || (vd === vp && d.createdAt > prev.createdAt)) porTipo.set(d.tipo, d);
  }
  return [...porTipo.values()];
}

type DocVto = { id: string; tipo: string; nombre: string; vencimiento: Date | null; createdAt: Date; url: string | null };

function armarItems(
  docs: DocVto[],
  obligatorios: readonly string[]
): ItemVencimiento[] {
  const conVto = docs.filter((d) => TIPOS_DOCUMENTO[d.tipo]?.alertaDias !== null);
  const items: ItemVencimiento[] = ultimosPorTipo(conVto).map((d) => {
    const { estado, dias } = estadoVencimiento(d.vencimiento, d.tipo);
    return { documentoId: d.id, tipo: d.tipo, nombre: d.nombre, vencimiento: d.vencimiento, estado, dias, url: d.url };
  });
  for (const t of obligatorios) {
    if (!items.some((i) => i.tipo === t)) {
      items.push({ documentoId: null, tipo: t, nombre: TIPOS_DOCUMENTO[t]?.label ?? t, vencimiento: null, estado: "falta", dias: null, url: null });
    }
  }
  const orden: Record<string, number> = { vencido: 0, falta: 1, por_vencer: 2, vigente: 3, sin_fecha: 4 };
  return items.sort((a, b) => orden[a.estado] - orden[b.estado] || (a.dias ?? 1e9) - (b.dias ?? 1e9));
}

function contar(g: Omit<GrupoVencimiento, "vencidos" | "porVencer" | "faltan">): GrupoVencimiento {
  return {
    ...g,
    vencidos: g.items.filter((i) => i.estado === "vencido").length,
    porVencer: g.items.filter((i) => i.estado === "por_vencer").length,
    faltan: g.items.filter((i) => i.estado === "falta").length,
  };
}

const SELECT_DOC = { id: true, tipo: true, nombre: true, vencimiento: true, createdAt: true, url: true } as const;

const ORDEN_ESTADO: Record<string, number> = { vencido: 0, falta: 1, por_vencer: 2, vigente: 3, sin_fecha: 4 };
const ordenarItems = (items: ItemVencimiento[]) =>
  items.sort((a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] || (a.dias ?? 1e9) - (b.dias ?? 1e9));

const norm = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Documentos de empresa obligatorios: ART vigente y F.931 del último mes. */
export const OBLIGATORIOS_EMPRESA = ["art", "f931"] as const;

/**
 * F.931: no vence, pero se presenta todos los meses. Al día si el último se cargó hace menos de
 * 40 días; "por vencer" hasta 60; después, "vencido" (desactualizado).
 */
function itemF931(docs: (DocVto & { fecha: Date | null })[], ahora: Date): ItemVencimiento {
  const f = docs.filter((d) => d.tipo === "f931").sort((a, b) => (b.fecha ?? b.createdAt).getTime() - (a.fecha ?? a.createdAt).getTime())[0];
  if (!f) return { documentoId: null, tipo: "f931", nombre: "F.931", vencimiento: null, estado: "falta", dias: null, url: null, href: "/admin/documentos" };
  const dias = Math.floor((ahora.getTime() - (f.fecha ?? f.createdAt).getTime()) / 86_400_000);
  return {
    documentoId: f.id, tipo: "f931", nombre: f.nombre, vencimiento: null, url: f.url, dias: null,
    estado: dias > 60 ? "vencido" : dias > 40 ? "por_vencer" : "vigente",
    nota: `${f.nombre} · cargado hace ${dias} d${dias > 40 ? " — falta el del último mes" : ""}`,
    href: "/admin/documentos",
  };
}

/** ¿La nómina / certificado de ART menciona a este empleado (por CUIL o por apellido + nombre)? */
export function artCubre(texto: string | null, e: { nombre: string; apellido: string | null; cuit: string | null }): boolean {
  if (!texto) return false;
  const cuil = (e.cuit ?? "").replace(/\D/g, "");
  if (cuil.length >= 8 && texto.replace(/\D/g, " ").split(" ").some((n) => n === cuil || (cuil.length === 11 && n === cuil.slice(2, 10)))) return true;
  const t = ` ${norm(texto)} `;
  const palabras = norm(`${e.apellido ?? ""} ${e.nombre}`).split(" ").filter((w) => w.length > 2);
  return palabras.length >= 2 && palabras.slice(0, 2).every((w) => t.includes(` ${w} `));
}

function itemTPR(v: { id: string; patente: string; tpr: string | null }): ItemVencimiento | null {
  const base = { documentoId: null, tipo: "tpr", nombre: "Habilitación TPR", vencimiento: null, dias: null, url: null, label: "Habilitación TPR", href: hrefVehiculo(v.patente) };
  if (v.tpr === "no_va") return null;
  if (v.tpr === "habilitado") return { ...base, estado: "vigente", nota: ESTADOS_TPR.habilitado };
  if (v.tpr === "pendiente") return { ...base, estado: "por_vencer", nota: "Documentación pendiente de aprobación en DocUX" };
  if (v.tpr === "no_registrado") return { ...base, estado: "falta", nota: "Darlo de alta en DocUX con su documentación" };
  return { ...base, estado: "falta", nota: "Indicá en la ficha si entra a TPR y su estado" };
}

/** Cuotas del seguro: cupones vencidos sin pago o próximo cupón (los pagos cancelan los cupones más viejos). */
function itemPagoSeguro(
  v: { id: string; patente: string; seguroPagoHasta: Date | null; documentos: Parameters<typeof estadoSeguro>[0] },
  ahora: Date
): ItemVencimiento {
  const s = estadoSeguro(v.documentos, null, v.seguroPagoHasta, ahora);
  const f = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { timeZone: "UTC" });
  const base = { documentoId: null, tipo: "cuotas_seguro", nombre: "Cuotas del seguro", label: "Cuotas del seguro", url: null, href: hrefVehiculo(v.patente) };
  if (s.pago === "sin_cupones") {
    return { ...base, vencimiento: null, dias: null, estado: "falta", etiqueta: "Sin cupones", nota: "Subí los cupones de las cuotas para controlar los pagos" };
  }
  if (s.pago === "impago") {
    const primera = s.cuotas.find((c) => !c.pagada)!;
    return {
      ...base, vencimiento: new Date(primera.vence), dias: null, estado: "vencido", etiqueta: "Cuota impaga",
      nota: `${s.impagas} cuota(s) vencida(s) sin pago registrado (la primera venció el ${f(primera.vence)})`,
    };
  }
  if (!s.proximo) return { ...base, vencimiento: null, dias: null, estado: "vigente", etiqueta: "Cuotas pagas", nota: "Todos los cupones cargados tienen su pago" };
  return {
    ...base,
    vencimiento: new Date(s.proximo.vence),
    dias: s.proximo.dias,
    estado: s.pago === "por_vencer" ? "por_vencer" : "vigente",
    nota: `Próxima cuota ${f(s.proximo.vence)}${s.proximo.monto ? ` · $ ${s.proximo.monto.toLocaleString("es-AR")}` : ""} (${textoDias(s.proximo.dias)})`,
  };
}

/** Un documento de TPR (DocUX) como ítem de Vencimientos: lo que TPR tiene aprobado, pendiente o vencido. */
function itemDocux(d: DocumentoDocux, n: number, ahora: Date): ItemVencimiento {
  const base = { documentoId: null, tipo: `tpr-docux-${n}`, nombre: d.doc, label: `TPR · ${d.doc}`, url: null, href: DOCUX_URL };
  const vto = d.vence ? new Date(`${d.vence}T00:00:00Z`) : null;
  if (d.aprobado) {
    const { estado, dias } = estadoVencimiento(vto, "credencial_tpr", ahora);
    return { ...base, vencimiento: vto, estado: vto ? estado : "vigente", dias, etiqueta: estado === "vencido" ? "Vencido en TPR" : undefined };
  }
  return {
    ...base,
    vencimiento: vto,
    dias: null,
    estado: "falta",
    etiqueta: `${d.estado} en TPR`,
    nota: d.motivo ? `Motivo: ${d.motivo}` : "Hay que cargarlo o esperar la aprobación en DocUX",
  };
}

/** Estado de la documentación de todos los choferes y vehículos activos. */
export async function resumenVencimientos() {
  const ahora = new Date();
  const [empleados, vehiculos, docsEmpresa, arts, docux] = await Promise.all([
    prisma.empleado.findMany({
      where: { activo: true },
      select: { id: true, nombre: true, apellido: true, cuit: true, documentos: { select: SELECT_DOC } },
      orderBy: { apellido: "asc" },
    }),
    prisma.vehiculo.findMany({
      where: { activo: true },
      select: {
        id: true, patente: true, marca: true, modelo: true, tipo: true, tpr: true, seguroPagoHasta: true,
        documentos: { select: { ...SELECT_DOC, fecha: true, emisor: true, monto: true, numero: true, archivoUrl: true } },
      },
      orderBy: { patente: "asc" },
    }),
    // Documentos de la empresa: sin vehículo ni empleado.
    prisma.documento.findMany({
      where: { vehiculoId: null, empleadoId: null },
      select: { ...SELECT_DOC, fecha: true },
    }),
    // Toda ART cargada (para ver qué choferes figuran en alguna nómina vigente).
    prisma.documento.findMany({
      where: { tipo: "art" },
      select: { ...SELECT_DOC, textoBusqueda: true, empleadoId: true },
    }),
    ultimoSyncDocux(),
  ]);
  const docsTpr = (docux?.documentos ?? []).map((d, n) => ({ d, item: itemDocux(d, n, ahora) }));
  const tprDe = (f: (d: DocumentoDocux) => boolean) => docsTpr.filter((x) => f(x.d)).map((x) => x.item);

  // Cobertura ART por chofer: la del propio legajo o una nómina que lo nombre; manda la de vencimiento más lejano.
  function itemART(e: (typeof empleados)[number]): ItemVencimiento {
    const cubre = arts
      .filter((a) => a.empleadoId === e.id || artCubre(a.textoBusqueda, e))
      .sort((a, b) => (b.vencimiento?.getTime() ?? 0) - (a.vencimiento?.getTime() ?? 0))[0];
    if (!cubre) {
      return {
        documentoId: null, tipo: "art", nombre: "Cobertura ART", label: "Cobertura ART", vencimiento: null, estado: "falta", dias: null, url: null,
        nota: "No figura en ninguna nómina de ART cargada", href: "/admin/documentos",
      };
    }
    const { estado, dias } = estadoVencimiento(cubre.vencimiento, "art", ahora);
    return { documentoId: cubre.id, tipo: "art", nombre: cubre.nombre, label: "Cobertura ART", vencimiento: cubre.vencimiento, estado, dias, url: cubre.url, href: "/admin/documentos" };
  }

  const choferes = empleados.map((e) =>
    contar({
      entidad: "chofer",
      id: e.id,
      nombre: `${e.apellido ? `${e.apellido}, ` : ""}${e.nombre}`,
      items: ordenarItems([
        ...armarItems(e.documentos, OBLIGATORIOS.chofer).filter((i) => i.tipo !== "art"),
        itemART(e),
        ...tprDe((d) => d.ambito === "persona" && d.empleadoId === e.id),
      ]),
    })
  );
  const vehs = vehiculos.map((v) =>
    contar({
      entidad: "vehiculo",
      id: v.id,
      href: hrefVehiculo(v.patente),
      nombre: `${v.patente} · ${v.tipo} ${v.marca} ${v.modelo}`.trim(),
      // Los obligatorios de vehículo aplican a camiones/semis; acoplados y chasis también llevan VTV y seguro.
      items: ordenarItems([
        ...armarItems(v.documentos.filter((d) => d.tipo !== "pago_seguro" && d.tipo !== "cupon_seguro"), OBLIGATORIOS.vehiculo),
        itemPagoSeguro(v, ahora),
        ...[itemTPR(v)].filter((i): i is ItemVencimiento => !!i),
      ]),
    })
  );

  // Personas que DocUX tiene en la nómina de Oro Blanco pero que no se reconocen en Empleados.
  const sinLegajo = [...new Set(docsTpr.filter((x) => x.d.ambito === "persona" && !x.d.empleadoId).map((x) => x.d.ente))].map((ente) =>
    contar({
      entidad: "chofer",
      id: `docux:${ente}`,
      nombre: `${ente} (en TPR, sin legajo en el admin)`,
      items: ordenarItems(tprDe((d) => d.ambito === "persona" && !d.empleadoId && d.ente === ente)),
    })
  );

  const empresa = contar({
    entidad: "empresa",
    id: "empresa",
    nombre: "Oro Blanco (empresa)",
    items: ordenarItems([
      ...armarItems(docsEmpresa.filter((d) => d.tipo !== "f931"), OBLIGATORIOS_EMPRESA.filter((t) => t !== "f931")),
      itemF931(docsEmpresa, ahora),
      ...tprDe((d) => d.ambito === "empresa"),
    ]).map((i) => ({ ...i, href: i.href ?? "/admin/documentos" })),
  });

  const todos = [...choferes, ...sinLegajo, ...vehs, empresa];
  return {
    empresa,
    choferes: [...choferes, ...sinLegajo],
    docuxFecha: docux?.documentos ? docux.fecha : null,
    vehiculos: vehs,
    vencidos: todos.reduce((s, g) => s + g.vencidos, 0),
    porVencer: todos.reduce((s, g) => s + g.porVencer, 0),
    faltan: todos.reduce((s, g) => s + g.faltan, 0),
  };
}

/** Documentos vencidos o por vencer del vehículo y/o chofer que se quieren asignar a un viaje. */
export async function problemasDeAsignacion(vehiculoId?: string | null, empleadoId?: string | null) {
  const out: { entidad: "chofer" | "vehiculo"; nombre: string; tipo: string; label: string; estado: EstadoVto; dias: number | null }[] = [];
  if (vehiculoId) {
    const v = await prisma.vehiculo.findUnique({ where: { id: vehiculoId }, select: { patente: true, documentos: { select: SELECT_DOC } } });
    if (v) {
      for (const i of armarItems(v.documentos, [])) {
        if (i.estado === "vencido" || i.estado === "por_vencer") {
          out.push({ entidad: "vehiculo", nombre: v.patente, tipo: i.tipo, label: TIPOS_DOCUMENTO[i.tipo]?.label ?? i.tipo, estado: i.estado, dias: i.dias });
        }
      }
    }
  }
  if (empleadoId) {
    const e = await prisma.empleado.findUnique({ where: { id: empleadoId }, select: { nombre: true, apellido: true, documentos: { select: SELECT_DOC } } });
    if (e) {
      for (const i of armarItems(e.documentos, [])) {
        if (i.estado === "vencido" || i.estado === "por_vencer") {
          out.push({ entidad: "chofer", nombre: `${e.apellido ?? ""} ${e.nombre}`.trim(), tipo: i.tipo, label: TIPOS_DOCUMENTO[i.tipo]?.label ?? i.tipo, estado: i.estado, dias: i.dias });
        }
      }
    }
  }
  return out;
}
