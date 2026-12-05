import { prisma } from "./prisma";
import { extraerJSON, normalizarPatente, num, str, visionIA } from "./eir";
import { fechaISO, parsearCuotas, type CuotaLeida } from "./documento-vehiculo";
import { TIPOS_DOCUMENTO } from "./vencimientos";
import { vincularEmpleado } from "./vinculos";

/**
 * Carga "subí y listo" de cualquier documento: la IA dice qué es (ART, F.931, póliza, VTV, licencia…),
 * de quién es y cuándo vence; se guarda solo, vinculado al vehículo o empleado si se reconoce, y con
 * un texto de búsqueda (personas, CUIL, dominios) para encontrarlo rápido después.
 */

const DESCRIPCIONES: Record<string, string> = {
  vtv: "VTV / RTO (revisión técnica) de un vehículo",
  seguro_vehiculo: "póliza o certificado de cobertura del seguro de UN vehículo",
  cupon_seguro: "cupón o boleta PARA PAGAR una o varias cuotas del seguro de UN vehículo (todavía no pagado; listá cada cuota en \"cuotas\")",
  pago_seguro: "recibo, ticket o comprobante de que YA SE PAGÓ una cuota del seguro de UN vehículo (en \"fechaEmision\" poné la fecha de pago)",
  habilitacion_municipal: "habilitación municipal de un vehículo",
  matafuego: "carga / control de matafuego",
  cedula: "cédula verde o azul / título del automotor",
  certificado_twistlocks: "certificado de twistlocks",
  licencia_profesional: "licencia de conducir (profesional) de una persona",
  psicoaptitud: "certificado de psicoaptitud / psicofísico de un chofer",
  libreta_sanitaria: "libreta sanitaria",
  seguro_vida: "seguro de vida obligatorio de empleados",
  seguro_ap: "seguro de accidentes personales (AP) de choferes: póliza, certificado o nómina de asegurados",
  credencial_tpr: "credencial o permiso de ingreso a la terminal TPR",
  recibo_sueldo: "recibo de sueldo de un empleado",
  gasto_combustible: "ticket o factura de combustible",
  comprobante_pago: "comprobante de pago / transferencia",
  art: "ART: certificado de cobertura, nómina de personal asegurado o cláusula de no repetición",
  f931: "formulario F.931 de ARCA/AFIP (declaración jurada de cargas sociales) o su acuse/pago",
  constancia_arca: "constancia de inscripción de ARCA/AFIP (CUIT)",
  seguro_carga: "seguro de carga, de responsabilidad civil de la empresa o de flota (varios vehículos)",
  habilitacion_empresa: "habilitación, registro o inscripción de la empresa (RUTA, CNRT, etc.)",
  dni: "DNI de una persona",
  alta_temprana: "constancia de alta temprana / Mi Simplificación de un empleado",
  otro: "cualquier otro documento",
  // No son "documentos": van a su propia sección.
  eir: "EIR (Equipment Interchange Receipt / comprobante de entrega o recepción de contenedor en la terminal)",
  pesada: "ticket de balanza / pesada de un camión o contenedor",
};

/** Tipos que la subida deriva a su sección (EIR, pesadas) en lugar de guardarlos como Documento. */
export const TIPOS_DERIVADOS = new Set(["eir", "pesada"]);

const PROMPT = `Sos un asistente administrativo de una empresa argentina de transporte de contenedores.
Mirá el documento y devolvé SOLO un objeto JSON (sin texto alrededor), con null en lo que no figure:
{
  "tipo": una de estas claves según lo que es el documento:
${Object.entries(DESCRIPCIONES).map(([k, d]) => `    "${k}": ${d}`).join("\n")}
  "titulo": título corto y claro en castellano (p. ej. "Nómina ART noviembre 2026", "Licencia de Pedro Lezcano"),
  "emisor": quién lo emite (aseguradora, ART, ARCA, municipio…),
  "numero": número de póliza / certificado / comprobante,
  "fechaEmision": "YYYY-MM-DD",
  "vencimiento": "YYYY-MM-DD" fin de vigencia o vencimiento,
  "periodo": "MM/AAAA" si corresponde a un mes (F.931, nómina ART, recibo de sueldo),
  "monto": importe total como número,
  "patentes": lista de dominios de vehículos que aparecen,
  "personas": lista de { "nombre": "APELLIDO, Nombre", "cuil": "solo dígitos o null" } de las personas que aparecen (todas las de una nómina),
  "vehiculo": { "marca", "modelo", "anio", "motor", "chasis" } si es el documento de UN vehículo, si no null,
  "cuotas": si es un cupón del seguro, TODAS las cuotas que figuren: [{ "vencimiento": "YYYY-MM-DD", "monto": número, "numero": "n° de cuota o null" }]; si no, [],
  "resumen": una línea con lo importante
}`;

export type LecturaDocumento = {
  tipo: string;
  titulo: string | null;
  emisor: string | null;
  numero: string | null;
  fechaEmision: string | null;
  vencimiento: string | null;
  periodo: string | null;
  monto: number | null;
  patentes: string[];
  personas: { nombre: string; cuil: string | null }[];
  vehiculo: { marca: string | null; modelo: string | null; anio: number | null; motor: string | null; chasis: string | null } | null;
  resumen: string | null;
  cuotas: CuotaLeida[];
};

const codigo = (v: unknown) => {
  const s = str(v, 40)?.toUpperCase().replace(/[\s.-]/g, "") ?? null;
  return s && /^[A-Z0-9]{4,30}$/.test(s) ? s : null;
};

export function parsearLectura(raw: string): LecturaDocumento | null {
  const j = extraerJSON(raw);
  if (!j) return null;
  const tipo = typeof j.tipo === "string" && (TIPOS_DOCUMENTO[j.tipo] || TIPOS_DERIVADOS.has(j.tipo)) ? j.tipo : "otro";
  const patentes = Array.isArray(j.patentes)
    ? [...new Set(j.patentes.map(normalizarPatente).filter((p): p is string => !!p && p.length >= 5 && p.length <= 10))].slice(0, 50)
    : [];
  const personas = Array.isArray(j.personas)
    ? j.personas
        .map((p) => {
          const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
          const nombre = str(o.nombre, 80);
          const cuil = String(o.cuil ?? "").replace(/\D/g, "");
          return nombre ? { nombre, cuil: cuil.length >= 7 && cuil.length <= 11 ? cuil : null } : null;
        })
        .filter((p): p is { nombre: string; cuil: string | null } => !!p)
        .slice(0, 300)
    : [];
  const v = (j.vehiculo && typeof j.vehiculo === "object" ? j.vehiculo : null) as Record<string, unknown> | null;
  const anio = v ? num(v.anio) : null;
  const monto = num(j.monto);
  const periodo = str(j.periodo, 7);
  return {
    tipo,
    titulo: str(j.titulo, 150),
    emisor: str(j.emisor, 120),
    numero: str(j.numero, 60),
    fechaEmision: fechaISO(j.fechaEmision),
    vencimiento: fechaISO(j.vencimiento),
    periodo: periodo && /^\d{2}\/\d{4}$/.test(periodo) ? periodo : null,
    monto: monto != null && monto > 0 && monto < 1e11 ? Math.round(monto * 100) / 100 : null,
    patentes,
    personas,
    vehiculo: v
      ? {
          marca: str(v.marca, 60),
          modelo: str(v.modelo, 80),
          anio: anio != null && Number.isInteger(anio) && anio >= 1950 && anio <= 2100 ? anio : null,
          motor: codigo(v.motor),
          chasis: codigo(v.chasis),
        }
      : null,
    resumen: str(j.resumen, 300),
    cuotas: parsearCuotas(j.cuotas),
  };
}

export async function leerDocumento(archivo: Buffer, mediaType: string) {
  const r = await visionIA(archivo, mediaType, PROMPT, "oroblanco");
  return { lectura: parsearLectura(r.raw), ...r };
}

const TIPOS_VEHICULO_DOC = new Set(["seguro_vehiculo", "cupon_seguro", "pago_seguro", "vtv", "cedula", "habilitacion_municipal", "matafuego", "certificado_twistlocks"]);

/** Vehículo y empleado a los que pertenece lo leído (solo si es uno, sin ambigüedad). */
export async function vincularLectura(l: LecturaDocumento): Promise<{ vehiculoId: string | null; empleadoId: string | null }> {
  const aplica = TIPOS_DOCUMENTO[l.tipo]?.aplica ?? "ambos";
  let vehiculoId: string | null = null;
  if (l.patentes.length && (aplica === "vehiculo" || aplica === "ambos")) {
    const vehiculos = await prisma.vehiculo.findMany({ select: { id: true, patente: true } });
    const ids = new Set(
      vehiculos.filter((v) => l.patentes.includes(normalizarPatente(v.patente) ?? "")).map((v) => v.id)
    );
    // Un documento de vehículo con varias patentes (p. ej. tractor + semi) va al primero que exista.
    if (ids.size === 1) vehiculoId = [...ids][0];
    else if (ids.size > 1 && TIPOS_VEHICULO_DOC.has(l.tipo)) {
      const primera = l.patentes.find((p) => vehiculos.some((v) => normalizarPatente(v.patente) === p && ids.has(v.id)));
      vehiculoId = vehiculos.find((v) => normalizarPatente(v.patente) === primera)?.id ?? null;
    }
  }
  let empleadoId: string | null = null;
  // Una nómina con varias personas es de la empresa: no se ata a nadie (se encuentra por el buscador).
  if (l.personas.length === 1 && (aplica === "chofer" || aplica === "ambos")) {
    const p = l.personas[0];
    if (p.cuil) {
      const empleados = await prisma.empleado.findMany({ where: { cuit: { not: null } }, select: { id: true, cuit: true } });
      const m = empleados.filter((e) => {
        const d = (e.cuit ?? "").replace(/\D/g, "");
        return d === p.cuil || (p.cuil!.length <= 8 && d.length === 11 && d.slice(2, 10).replace(/^0+/, "") === p.cuil!.replace(/^0+/, ""));
      });
      if (m.length === 1) empleadoId = m[0].id;
    }
    empleadoId ??= await vincularEmpleado(p.nombre);
  }
  return { vehiculoId, empleadoId };
}

/** Texto para el buscador: lo que no está en otras columnas (personas, CUIL, dominios, período, resumen). */
export function textoBusqueda(l: LecturaDocumento): string {
  return [
    l.periodo && `periodo ${l.periodo}`,
    l.patentes.join(" "),
    l.personas.map((p) => `${p.nombre}${p.cuil ? ` ${p.cuil}` : ""}`).join(" · "),
    l.resumen,
  ]
    .filter(Boolean)
    .join(" | ")
    .slice(0, 8000);
}

export function nombreDocumento(l: LecturaDocumento, archivo: string): string {
  if (l.titulo) return l.titulo;
  const base = TIPOS_DOCUMENTO[l.tipo]?.label ?? "Documento";
  return [base, l.periodo, l.emisor].filter(Boolean).join(" — ") || archivo;
}

export { TIPOS_VEHICULO_DOC };
