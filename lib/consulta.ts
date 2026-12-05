// Asistente de consulta (/admin/preguntar): lógica pura, sin Prisma ni red (se testea con
// `npx tsx scripts/test-consulta.mts`). Solo LECTURA: la IA (o el lector por palabras clave) elige UNA
// herramienta de una lista cerrada + parámetros; el servidor la ejecuta (lib/consulta-server.ts) y la
// respuesta se arma acá con plantillas, así los números salen de la base y nunca los inventa la IA.
import { normalizarTexto } from "./tarifas-calculo";
import { mesActual, mesAnterior, nombreMes, parseMes, type Mes } from "./reportes-calculo";
import { ESTADO_VIAJE_LABELS, TIPOS_GASTO } from "./constants";

// ── Herramientas ─────────────────────────────────────────────────────────────

export const HERRAMIENTAS = {
  facturado: "Cuánto se facturó (facturas emitidas, neto y total) en un mes. Params: mes.",
  cobrado: "Cuánto se cobró (pagos/cheques recibidos de clientes) en un mes. Params: mes.",
  gastos: "Cuánto se gastó en un mes y en qué (combustible, peajes, sueldos…). Params: mes.",
  ganancia: "Margen o ganancia del mes: facturado neto menos gastos. Params: mes.",
  deudores: "Quién debe plata / saldos de cuenta corriente por cobrar. Params: cliente (opcional, para la deuda de uno).",
  por_facturar: "Viajes terminados que todavía no se facturaron y cuánto suman. Sin params.",
  vencimientos: "Papeles de choferes, vehículos y empresa vencidos o que vencen en los próximos N días (VTV, licencias, ART…). Params: dias.",
  seguros: "Estado de los seguros: pólizas de vehículos vencidas o impagas y choferes sin accidentes personales (AP). Sin params.",
  viajes: "Cantidad de viajes de un mes, opcionalmente de un chofer o de un cliente. Params: mes, chofer, cliente.",
  en_curso: "Viajes en la calle ahora mismo (pendientes, en curso, en TPR). Sin params.",
} as const;

export type Herramienta = keyof typeof HERRAMIENTAS;
export const NOMBRES_HERRAMIENTAS = Object.keys(HERRAMIENTAS) as Herramienta[];

export type Eleccion = {
  herramienta: Herramienta;
  /** "YYYY-MM"; null = mes actual. */
  mes: string | null;
  /** Ventana de vencimientos; null = 30 días. */
  dias: number | null;
  chofer: string | null;
  cliente: string | null;
};

export const DIAS_DEFAULT = 30;
export const MAX_DIAS = 365;

/** Preguntas de ejemplo (chips de la pantalla). */
export const SUGERENCIAS = [
  "¿Cuánto facturé este mes?",
  "¿Quién me debe?",
  "¿Qué vence esta semana?",
  "¿Qué falta facturar?",
  "¿Cuánto cobré este mes?",
  "¿Cuántos viajes hice el mes pasado?",
  "¿Cómo están los seguros?",
  "¿Cuánto gané este mes?",
];

// ── Fechas ───────────────────────────────────────────────────────────────────

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const contiene = (texto: string, frase: string) => !!frase && ` ${texto} `.includes(` ${frase} `);

/**
 * Mes mencionado en el texto (ya normalizado): "este mes", "mes pasado", "noviembre", "noviembre 2025",
 * "setiembre". Un mes sin año que todavía no llegó este año se toma del año anterior. null si no dice.
 */
export function mesDelTexto(n: string, ahora = new Date()): string | null {
  const actual = mesActual(ahora);
  if (/\b(mes pasado|mes anterior|ultimo mes)\b/.test(n)) return mesAnterior(actual).clave;
  const t = n.replace(/\bsetiembre\b/g, "septiembre");
  for (let i = 0; i < 12; i++) {
    const r = new RegExp(`\\b${MESES[i]}\\b(?:\\s+(?:de\\s+|del\\s+)?(\\d{4}))?`).exec(t);
    if (!r) continue;
    const y = r[1] ? Number(r[1]) : i + 1 > actual.m ? actual.y - 1 : actual.y;
    return parseMes(`${y}-${String(i + 1).padStart(2, "0")}`)?.clave ?? null;
  }
  if (/\b(este mes|del mes|en el mes|mes actual)\b/.test(n)) return actual.clave;
  return null;
}

/** Ventana en días ("hoy", "esta semana", "15 días", "este mes"). null si no dice. */
export function diasDelTexto(n: string): number | null {
  const num = /\b(\d{1,3})\s*dias?\b/.exec(n);
  if (num) return Math.min(MAX_DIAS, Number(num[1]));
  if (/\b(hoy|ya vencid[oa]s?|vencid[oa]s?)\b/.test(n) && !/\b(semana|mes|quincena)\b/.test(n)) return 0;
  if (/\bmanana\b/.test(n)) return 1;
  if (/\b(semana|7 dias)\b/.test(n)) return /\bproxima semana|semana que viene\b/.test(n) ? 14 : 7;
  if (/\bquincena\b/.test(n)) return 15;
  if (/\bmes\b/.test(n)) return 30;
  return null;
}

// ── Nombres (choferes y clientes) ────────────────────────────────────────────

const RELLENO = new Set(["sa", "srl", "sas", "sh", "de", "del", "la", "las", "el", "los", "y", "e", "cia", "hnos", "s", "a", "r", "l"]);

/** Palabras con las que se puede nombrar a alguien: "Torres", "Juan Torres", "Fc". */
function claves(nombre: string): string[] {
  return normalizarTexto(nombre)
    .split(" ")
    .filter((w) => w.length >= 2 && !RELLENO.has(w) && !/^\d+$/.test(w));
}

/**
 * Primer nombre de la lista que aparece en el texto (normalizado). Para choferes alcanza con el apellido
 * o el nombre; para clientes, con su primera palabra significativa ("Fc" → "FC LOGISTICA SA").
 */
export function buscarNombre(n: string, nombres: string[], modo: "chofer" | "cliente"): string | null {
  let mejor: { nombre: string; peso: number } | null = null;
  for (const nombre of nombres) {
    const ks = claves(nombre);
    if (!ks.length) continue;
    // Chofer: apellido o nombre (3+ letras). Cliente: nombre completo o su primera palabra ("fc").
    const candidatas = modo === "cliente" ? [ks.join(" "), ks[0]] : ks.filter((k) => k.length >= 3);
    for (const k of candidatas) {
      if (contiene(n, k) && (!mejor || k.length > mejor.peso)) mejor = { nombre, peso: k.length };
    }
  }
  return mejor?.nombre ?? null;
}

// ── Ruteo por palabras clave (sin IA) ───────────────────────────────────────

const REGLAS: [Herramienta, RegExp][] = [
  ["seguros", /\b(segur\w*|poliza\w*|ap|accidentes personales|cupon\w*)\b/],
  ["deudores", /\b(deb(e|en)|deud\w*|adeud\w*|por cobrar|falta cobrar|sin cobrar|saldos?|cuenta corriente|moros\w*)\b/],
  ["por_facturar", /\b(facturar|sin factura|sin facturar)\b/],
  ["vencimientos", /\b(venc\w*|vto\w*|papeles|documentos?|vtv|licencias?|carnet|psicofisico|psicoaptitud|art|habilitaci\w*)\b/],
  ["cobrado", /\b(cobr(e|o|amos|aron|ado|ados|anza|anzas)|me pagaron|pagos?|ingres\w*|cheques?)\b/],
  ["ganancia", /\b(gane|ganamos|gano|ganancia\w*|margen|rentab\w*|utilidad\w*|resultado)\b/],
  ["gastos", /\b(gast\w*|combustible|gasoil|peajes?|sueldos?)\b/],
  ["en_curso", /\b(en curso|en la calle|andando|viajando|en viaje|ahora)\b/],
  ["viajes", /\b(viajes?|fletes?|vueltas?|hizo|hice|hicimos|hicieron)\b/],
  ["facturado", /\b(factur\w*|vend\w*|ventas?)\b/],
];

/**
 * Pregunta → herramienta + parámetros, por palabras clave. Mismas herramientas que usa la IA.
 * null si no se reconoce nada (la pantalla muestra las sugerencias).
 */
export function rutearPorPalabras(
  texto: string,
  catalogo: { choferes: string[]; clientes: string[] },
  ahora = new Date()
): Eleccion | null {
  const n = normalizarTexto(texto);
  if (!n) return null;
  const chofer = buscarNombre(n, catalogo.choferes, "chofer");
  const cliente = buscarNombre(n, catalogo.clientes, "cliente");
  let herramienta = REGLAS.find(([, re]) => re.test(n))?.[0] ?? null;
  // "¿Cuánto hizo Torres?" / "¿y Fc?": un nombre solo apunta a viajes (chofer) o a la deuda (cliente).
  if (!herramienta && chofer) herramienta = "viajes";
  if (!herramienta && cliente) herramienta = "deudores";
  if (!herramienta) return null;
  return normalizarEleccion({ herramienta, mes: mesDelTexto(n, ahora), dias: diasDelTexto(n), chofer, cliente });
}

/** Limpia los parámetros según la herramienta (los que no usa quedan en null). */
export function normalizarEleccion(e: Eleccion): Eleccion {
  const usaMes = ["facturado", "cobrado", "gastos", "ganancia", "viajes"].includes(e.herramienta);
  return {
    herramienta: e.herramienta,
    mes: usaMes ? e.mes : null,
    dias: e.herramienta === "vencimientos" ? e.dias : null,
    chofer: e.herramienta === "viajes" ? e.chofer : null,
    cliente: e.herramienta === "viajes" || e.herramienta === "deudores" ? e.cliente : null,
  };
}

// ── IA: prompt y validación de lo que devuelve ──────────────────────────────

export function promptConsulta(pregunta: string, catalogo: { choferes: string[]; clientes: string[] }, ahora = new Date()): string {
  const mes = mesActual(ahora);
  const herramientas = NOMBRES_HERRAMIENTAS.map((h) => `- ${h}: ${HERRAMIENTAS[h]}`).join("\n");
  return `Sos el asistente de consultas del dueño de una empresa argentina de transporte de cargas.
Tu ÚNICA tarea es elegir qué consulta de solo lectura responde la pregunta. No respondas la pregunta ni inventes números.
Hoy es ${new Date(ahora.getTime() - 3 * 3600_000).toISOString().slice(0, 10)} (mes actual ${mes.clave}).
Devolvé SOLO un objeto JSON (sin texto alrededor ni markdown):
{ "herramienta": una de ${JSON.stringify(NOMBRES_HERRAMIENTAS)} o null si ninguna sirve,
  "mes": "YYYY-MM" si la pregunta habla de un mes ("noviembre" → el último noviembre que ya empezó; "mes pasado"), si no null,
  "dias": número de días hacia adelante para vencimientos ("esta semana" → 7, "hoy" → 0, "este mes" → 30) o null,
  "chofer": nombre del chofer tal como figura en la lista, o null,
  "cliente": nombre del cliente tal como figura en la lista, o null }

HERRAMIENTAS:
${herramientas}

CHOFERES:
${catalogo.choferes.slice(0, 200).join("\n") || "(ninguno)"}

CLIENTES:
${catalogo.clientes.slice(0, 300).join("\n") || "(ninguno)"}

PREGUNTA:
"""${pregunta.slice(0, 500)}"""`;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null);

/**
 * Valida el JSON de la IA contra la lista cerrada. Herramienta desconocida → null. Un chofer/cliente que no
 * está en el catálogo se descarta (la IA no puede inventar a quién consultar).
 */
export function eleccionDesdeIA(j: Record<string, unknown> | null, catalogo: { choferes: string[]; clientes: string[] }): Eleccion | null {
  if (!j) return null;
  const h = j.herramienta;
  if (typeof h !== "string" || !(NOMBRES_HERRAMIENTAS as string[]).includes(h)) return null;
  const mes = parseMes(j.mes)?.clave ?? null;
  const diasNum = typeof j.dias === "number" ? j.dias : typeof j.dias === "string" ? Number(j.dias) : NaN;
  const dias = Number.isFinite(diasNum) && diasNum >= 0 ? Math.min(MAX_DIAS, Math.round(diasNum)) : null;
  const enLista = (v: string | null, lista: string[], modo: "chofer" | "cliente") => {
    if (!v) return null;
    const exacto = lista.find((x) => normalizarTexto(x) === normalizarTexto(v));
    return exacto ?? buscarNombre(normalizarTexto(v), lista, modo);
  };
  return normalizarEleccion({
    herramienta: h as Herramienta,
    mes,
    dias,
    chofer: enLista(str(j.chofer), catalogo.choferes, "chofer"),
    cliente: enLista(str(j.cliente), catalogo.clientes, "cliente"),
  });
}

// ── Datos que devuelve cada herramienta (los arma lib/consulta-server.ts) ───

export type Datos =
  | { herramienta: "facturado"; mes: Mes; neto: number; total: number; cantidad: number }
  | { herramienta: "cobrado"; mes: Mes; total: number; cantidad: number }
  | { herramienta: "gastos"; mes: Mes; total: number; porCategoria: { tipo: string; monto: number; cantidad: number }[] }
  | { herramienta: "ganancia"; mes: Mes; facturadoNeto: number; egresos: number; margen: number; margenPct: number | null }
  | {
      herramienta: "deudores";
      cliente: string | null;
      total: number;
      vencidoMas30: number;
      filas: { clienteId: string; cliente: string; saldo: number; mas30: number }[];
    }
  | { herramienta: "por_facturar"; viajes: number; monto: number; sinPrecio: number; porCliente: { cliente: string; viajes: number; monto: number }[] }
  | { herramienta: "vencimientos"; dias: number; items: { quien: string; que: string; dias: number | null; href: string | null }[] }
  | {
      herramienta: "seguros";
      vencidos: number;
      porVencer: number;
      sinDatos: number;
      choferesSinAP: number;
      detalle: { quien: string; que: string }[];
    }
  | {
      herramienta: "viajes";
      mes: Mes;
      chofer: string | null;
      cliente: string | null;
      total: number;
      porEstado: { estado: string; cantidad: number }[];
    }
  | { herramienta: "en_curso"; total: number; porEstado: { estado: string; cantidad: number }[] };

export type Linea = { label: string; valor: string; href?: string };

export type Respuesta = {
  herramienta: Herramienta;
  titulo: string;
  /** Una oración con el dato principal (se lee en voz alta / se copia). */
  texto: string;
  lineas: Linea[];
  href: string;
  hrefLabel: string;
};

// ── Plantillas ───────────────────────────────────────────────────────────────

export const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-AR")}`;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const MAX_LINEAS = 8;

function textoDiasVto(d: number | null): string {
  if (d == null) return "sin fecha";
  if (d < 0) return `vencido hace ${plural(-d, "día", "días")}`;
  if (d === 0) return "vence hoy";
  if (d === 1) return "vence mañana";
  return `vence en ${d} días`;
}

function ventana(dias: number): string {
  if (dias === 0) return "hoy";
  if (dias === 1) return "hasta mañana";
  if (dias === 7) return "esta semana";
  if (dias === 30) return "en los próximos 30 días";
  return `en los próximos ${dias} días`;
}

const estados = (porEstado: { estado: string; cantidad: number }[]): Linea[] =>
  porEstado.filter((e) => e.cantidad > 0).map((e) => ({ label: ESTADO_VIAJE_LABELS[e.estado] ?? e.estado, valor: String(e.cantidad) }));

/** Datos exactos → respuesta en castellano + link a la pantalla donde se ve el detalle. */
export function armarRespuesta(d: Datos): Respuesta {
  switch (d.herramienta) {
    case "facturado": {
      const mes = nombreMes(d.mes);
      return {
        herramienta: d.herramienta,
        titulo: `Facturado en ${mes}`,
        texto: d.cantidad
          ? `En ${mes} facturaste ${pesos(d.total)} con IVA (${pesos(d.neto)} neto) en ${plural(d.cantidad, "comprobante", "comprobantes")}.`
          : `En ${mes} no hay facturas emitidas cargadas.`,
        lineas: d.cantidad
          ? [
              { label: "Total con IVA", valor: pesos(d.total) },
              { label: "Neto", valor: pesos(d.neto) },
              { label: "Comprobantes", valor: String(d.cantidad) },
            ]
          : [],
        href: `/admin/reportes?mes=${d.mes.clave}`,
        hrefLabel: "Ver reporte del mes",
      };
    }
    case "cobrado": {
      const mes = nombreMes(d.mes);
      return {
        herramienta: d.herramienta,
        titulo: `Cobrado en ${mes}`,
        texto: d.cantidad
          ? `En ${mes} cobraste ${pesos(d.total)} en ${plural(d.cantidad, "pago", "pagos")}.`
          : `En ${mes} no hay cobros cargados.`,
        lineas: d.cantidad ? [{ label: "Total cobrado", valor: pesos(d.total) }, { label: "Pagos", valor: String(d.cantidad) }] : [],
        href: "/admin/pagos",
        hrefLabel: "Ver pagos",
      };
    }
    case "gastos": {
      const mes = nombreMes(d.mes);
      return {
        herramienta: d.herramienta,
        titulo: `Gastos de ${mes}`,
        texto: d.total ? `En ${mes} gastaste ${pesos(d.total)}.` : `En ${mes} no hay gastos cargados.`,
        lineas: d.porCategoria
          .slice(0, MAX_LINEAS)
          .map((c) => ({ label: TIPOS_GASTO[c.tipo] ?? c.tipo, valor: pesos(c.monto) })),
        href: "/admin/gastos",
        hrefLabel: "Ver gastos",
      };
    }
    case "ganancia": {
      const mes = nombreMes(d.mes);
      const pct = d.margenPct != null ? ` (${d.margenPct.toLocaleString("es-AR")}% de lo facturado)` : "";
      return {
        herramienta: d.herramienta,
        titulo: `Margen de ${mes}`,
        texto:
          d.facturadoNeto || d.egresos
            ? `En ${mes} el margen da ${pesos(d.margen)}${pct}: facturaste ${pesos(d.facturadoNeto)} neto y gastaste ${pesos(d.egresos)}.`
            : `En ${mes} todavía no hay facturas ni gastos cargados.`,
        lineas: [
          { label: "Facturado neto", valor: pesos(d.facturadoNeto) },
          { label: "Gastos y sueldos", valor: pesos(d.egresos) },
          { label: "Margen", valor: pesos(d.margen) },
        ],
        href: `/admin/reportes?mes=${d.mes.clave}`,
        hrefLabel: "Ver reporte del mes",
      };
    }
    case "deudores": {
      const deben = d.filas.filter((f) => f.saldo > 1);
      if (d.cliente) {
        const f = d.filas[0];
        const saldo = f?.saldo ?? 0;
        return {
          herramienta: d.herramienta,
          titulo: `Cuenta de ${d.cliente}`,
          texto:
            saldo > 1
              ? `${d.cliente} te debe ${pesos(saldo)}${f && f.mas30 > 1 ? `, de los cuales ${pesos(f.mas30)} tienen más de 30 días` : ""}.`
              : `${d.cliente} no te debe nada.`,
          lineas: f && saldo > 1 ? [{ label: "Saldo", valor: pesos(saldo) }, { label: "Más de 30 días", valor: pesos(f.mas30) }] : [],
          href: f ? `/admin/cuenta-corriente/${f.clienteId}` : "/admin/cuenta-corriente",
          hrefLabel: "Ver cuenta corriente",
        };
      }
      return {
        herramienta: d.herramienta,
        titulo: "Por cobrar",
        texto: deben.length
          ? `Te deben ${pesos(d.total)} entre ${plural(deben.length, "cliente", "clientes")}${d.vencidoMas30 > 1 ? `; ${pesos(d.vencidoMas30)} tienen más de 30 días` : ""}.${deben[0] ? ` El que más debe es ${deben[0].cliente} (${pesos(deben[0].saldo)}).` : ""}`
          : "Nadie te debe: está todo cobrado.",
        lineas: deben.slice(0, MAX_LINEAS).map((f) => ({ label: f.cliente, valor: pesos(f.saldo), href: `/admin/cuenta-corriente/${f.clienteId}` })),
        href: "/admin/cuenta-corriente",
        hrefLabel: "Ver cuenta corriente",
      };
    }
    case "por_facturar": {
      const sinPrecio = d.sinPrecio ? ` (${plural(d.sinPrecio, "viaje sin precio", "viajes sin precio")})` : "";
      return {
        herramienta: d.herramienta,
        titulo: "Por facturar",
        texto: d.viajes
          ? `Faltan facturar ${plural(d.viajes, "viaje", "viajes")} por ${pesos(d.monto)}${sinPrecio}.`
          : "No falta facturar nada: todos los viajes terminados tienen factura.",
        lineas: d.porCliente
          .slice(0, MAX_LINEAS)
          .map((c) => ({ label: `${c.cliente} · ${plural(c.viajes, "viaje", "viajes")}`, valor: c.monto ? pesos(c.monto) : "sin precio" })),
        href: "/admin/facturar",
        hrefLabel: "Ir a Por facturar",
      };
    }
    case "vencimientos": {
      const vencidos = d.items.filter((i) => i.dias != null && i.dias < 0).length;
      const porVencer = d.items.length - vencidos;
      const partes = [
        vencidos ? plural(vencidos, "ya vencido", "ya vencidos") : null,
        porVencer ? `${plural(porVencer, "vence", "vencen")} ${ventana(d.dias)}` : null,
      ].filter(Boolean);
      return {
        herramienta: d.herramienta,
        titulo: "Vencimientos",
        texto: !d.items.length
          ? `No vence nada ${ventana(d.dias)} y no hay papeles vencidos.`
          : `${partes.join(" y ")}${porVencer || d.dias === 0 ? "" : `; no vence nada más ${ventana(d.dias)}`}.`.replace(/^./, (c) => c.toUpperCase()),
        lineas: d.items
          .slice(0, MAX_LINEAS)
          .map((i) => ({ label: `${i.quien} · ${i.que}`, valor: textoDiasVto(i.dias), ...(i.href ? { href: i.href } : {}) })),
        href: "/admin/vencimientos",
        hrefLabel: "Ver vencimientos",
      };
    }
    case "seguros": {
      const partes = [
        d.vencidos ? plural(d.vencidos, "vehículo con el seguro vencido o impago", "vehículos con el seguro vencido o impago") : null,
        d.porVencer ? plural(d.porVencer, "póliza por vencer", "pólizas por vencer") : null,
        d.sinDatos ? plural(d.sinDatos, "vehículo sin datos de seguro", "vehículos sin datos de seguro") : null,
        d.choferesSinAP ? plural(d.choferesSinAP, "chofer sin accidentes personales vigente", "choferes sin accidentes personales vigente") : null,
      ].filter(Boolean);
      return {
        herramienta: d.herramienta,
        titulo: "Seguros",
        texto: partes.length ? `Hay ${partes.join(", ")}.` : "Los seguros están al día.",
        lineas: d.detalle.slice(0, MAX_LINEAS).map((x) => ({ label: x.quien, valor: x.que })),
        href: "/admin/flota/seguros",
        hrefLabel: "Ver seguros",
      };
    }
    case "viajes": {
      const mes = nombreMes(d.mes);
      const quien = [d.chofer, d.cliente ? `para ${d.cliente}` : null].filter(Boolean).join(" ");
      const sujeto = d.chofer ? `${d.chofer} hizo` : "hubo";
      const para = d.cliente ? ` para ${d.cliente}` : "";
      return {
        herramienta: d.herramienta,
        titulo: `Viajes de ${mes}${quien ? ` · ${quien}` : ""}`,
        texto: `En ${mes} ${sujeto} ${plural(d.total, "viaje", "viajes")}${para} (sin contar presupuestos ni cancelados).`,
        lineas: estados(d.porEstado),
        href: "/admin/viajes",
        hrefLabel: "Ver viajes",
      };
    }
    case "en_curso":
      return {
        herramienta: d.herramienta,
        titulo: "En la calle",
        texto: d.total ? `Hay ${plural(d.total, "viaje", "viajes")} sin terminar.` : "No hay viajes en la calle.",
        lineas: estados(d.porEstado),
        href: "/admin/operaciones",
        hrefLabel: "Ver tablero",
      };
  }
}

/** Respuesta cuando no se entendió la pregunta. */
// ── Permisos: herramientas de montos (sección Plata, lib/permisos.ts) ───────

/** Herramientas que devuelven montos: sin acceso a Plata responden "sin acceso". */
export const HERRAMIENTAS_PLATA: readonly Herramienta[] = ["facturado", "cobrado", "gastos", "ganancia", "deudores", "por_facturar"];

export const esHerramientaPlata = (h: Herramienta) => HERRAMIENTAS_PLATA.includes(h);

export function respuestaSinAccesoPlata(herramienta: Herramienta): Respuesta {
  return {
    herramienta,
    titulo: "Sin acceso",
    texto: "Tu cuenta no tiene acceso a los montos (sección Plata).",
    lineas: [],
    href: "/admin",
    hrefLabel: "Ir al inicio",
  };
}

export const NO_ENTENDI = "No entendí la pregunta. Probá con alguna de estas:";

/** Estados que cuentan como viaje hecho o en marcha (sin presupuestos ni cancelados). */
export const ESTADOS_VIAJE_REAL = ["PENDIENTE", "EN_CURSO", "EN_TPR", "EIR_RECIBIDO", "FACTURADO", "COBRADO"] as const;

