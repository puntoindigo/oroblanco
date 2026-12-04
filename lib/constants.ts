export const PROVINCIAS = [
  "Buenos Aires",
  "Ciudad Autónoma de Buenos Aires",
  "Catamarca",
  "Chaco",
  "Chubut",
  "Córdoba",
  "Corrientes",
  "Entre Ríos",
  "Formosa",
  "Jujuy",
  "La Pampa",
  "La Rioja",
  "Mendoza",
  "Misiones",
  "Neuquén",
  "Río Negro",
  "Salta",
  "San Juan",
  "San Luis",
  "Santa Cruz",
  "Santa Fe",
  "Santiago del Estero",
  "Tierra del Fuego",
  "Tucumán",
  "— Internacional —",
  "Bolivia",
  "Brasil",
  "Chile",
  "Paraguay",
  "Uruguay",
];

export const TIPOS_CARGA = [
  "Carga General",
  "Contenedor",
  "Granel Sólido",
  "Granel Líquido",
  "Refrigerada",
  "Peligrosa",
  "Sobredimensionada",
  "Automóviles",
  "Materiales de Construcción",
  "Puerto / Import / Export",
];

export const TIPOS_VEHICULO = [
  "Camión",
  "Semi",
  "Camioneta",
  "Acoplado",
  "Chasis",
  "Tanque",
];

/** Lo que va enganchado detrás del tractor: un chofer tiene un camión/tractor Y uno de estos. */
export const TIPOS_REMOLQUE = ["Semi", "Acoplado", "Chasis", "Tanque"];
export const esRemolque = (tipo: string | null | undefined) => {
  const t = (tipo ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return !/tractor/.test(t) && /semi|acoplado|remolque|chasis|tanque|batea|carreton|playo|portacont/.test(t);
};

export const TIPOS_GASTO: Record<string, string> = {
  COMBUSTIBLE: "Combustible",
  PEAJE: "Peaje",
  MANTENIMIENTO: "Mantenimiento",
  NEUMATICOS: "Neumáticos",
  SEGURO: "Seguro",
  IMPUESTO: "Impuesto",
  SUELDO: "Sueldo / Viático",
  OTRO: "Otro",
};

export const ESTADO_VIAJE_LABELS: Record<string, string> = {
  PRESUPUESTO: "Presupuesto",
  PENDIENTE: "Pendiente",
  EN_CURSO: "En curso",
  EN_TPR: "En TPR",
  EIR_RECIBIDO: "EIR recibido",
  FACTURADO: "Facturado",
  COBRADO: "Cobrado",
  CANCELADO: "Cancelado",
};

export const ESTADO_VIAJE_COLORS: Record<string, string> = {
  PRESUPUESTO: "bg-gray-100 text-gray-700",
  PENDIENTE: "bg-yellow-100 text-yellow-800",
  EN_CURSO: "bg-blue-100 text-blue-800",
  EN_TPR: "bg-cyan-100 text-cyan-800",
  EIR_RECIBIDO: "bg-indigo-100 text-indigo-800",
  FACTURADO: "bg-purple-100 text-purple-800",
  COBRADO: "bg-green-100 text-green-800",
  CANCELADO: "bg-red-100 text-red-700",
};

export const MOVIMIENTO_EIR_LABELS: Record<string, string> = {
  ENTREGA_LLENO: "Entrega lleno",
  RECEPCION_LLENO: "Recepción lleno",
  ENTREGA_VACIO: "Entrega vacío",
  RECEPCION_VACIO: "Recepción vacío",
  OTRO: "Otro",
};

export const TIPOS_CONTENEDOR = ["20DV", "40DV", "40HC", "20RF", "40RH", "HK40", "20OT", "40OT", "20FR", "40FR"];

export const ARMADORES = ["MAERSK", "MSC", "HAPAG-LLOYD", "CMA CGM", "COSCO", "ONE", "EVERGREEN", "HMM", "ZIM", "PIL"];

/** Estado del vehículo en TPR (DocUX). null = sin indicar. */
export const ESTADOS_TPR: Record<string, string> = {
  habilitado: "Habilitado en TPR",
  pendiente: "Pendiente de aprobación en TPR",
  no_registrado: "Entra a TPR pero no está dado de alta",
  no_va: "No entra a TPR",
};
