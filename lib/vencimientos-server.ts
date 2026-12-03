import { prisma } from "./prisma";
import { estadoVencimiento, OBLIGATORIOS, TIPOS_DOCUMENTO, type EstadoVto } from "./vencimientos";

export type ItemVencimiento = {
  documentoId: string | null; // null = falta cargar
  tipo: string;
  nombre: string;
  vencimiento: Date | null;
  estado: EstadoVto | "falta";
  dias: number | null;
  url: string | null;
};

export type GrupoVencimiento = {
  entidad: "chofer" | "vehiculo";
  id: string;
  nombre: string;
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

function armarItems(
  docs: { id: string; tipo: string; nombre: string; vencimiento: Date | null; createdAt: Date; url: string | null }[],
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

/** Estado de la documentación de todos los choferes y vehículos activos. */
export async function resumenVencimientos() {
  const [empleados, vehiculos] = await Promise.all([
    prisma.empleado.findMany({
      where: { activo: true },
      select: { id: true, nombre: true, apellido: true, documentos: { select: SELECT_DOC } },
      orderBy: { apellido: "asc" },
    }),
    prisma.vehiculo.findMany({
      where: { activo: true },
      select: { id: true, patente: true, marca: true, modelo: true, tipo: true, documentos: { select: SELECT_DOC } },
      orderBy: { patente: "asc" },
    }),
  ]);

  const choferes = empleados.map((e) =>
    contar({
      entidad: "chofer",
      id: e.id,
      nombre: `${e.apellido ? `${e.apellido}, ` : ""}${e.nombre}`,
      items: armarItems(e.documentos, OBLIGATORIOS.chofer),
    })
  );
  const vehs = vehiculos.map((v) =>
    contar({
      entidad: "vehiculo",
      id: v.id,
      nombre: `${v.patente} · ${v.tipo} ${v.marca} ${v.modelo}`.trim(),
      // Los obligatorios de vehículo aplican a camiones/semis; acoplados y chasis también llevan VTV y seguro.
      items: armarItems(v.documentos, OBLIGATORIOS.vehiculo),
    })
  );

  const todos = [...choferes, ...vehs];
  return {
    choferes,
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
