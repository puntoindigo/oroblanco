// Tests puros (sin red ni base) del cálculo de liquidaciones de choferes y del semáforo de mantenimiento.
// Uso: npx tsx scripts/test-liquidacion.mts
import {
  avisoRecalculo,
  calcularLiquidacion,
  parseFechaDia,
  precioNeto,
  rangoPeriodo,
  sumarAdelantos,
  validarEntradaLiquidacion,
  validarParams,
} from "../lib/liquidacion-calculo";
import {
  estadoProximo,
  parseKm,
  pendientesPorTipo,
  validarEntradaMantenimiento,
} from "../lib/mantenimiento-calculo";
import { validarCambiosGasto } from "../lib/gastos";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};
const lanza = (fn: () => unknown, re: RegExp, m: string) => {
  try {
    fn();
    ok(false, m);
  } catch (e) {
    ok(re.test(String(e)), `${m} (${String(e).slice(0, 80)})`);
  }
};

const viajes = [
  { id: "a", precio: 121_000, precioConIva: true }, // neto 100.000
  { id: "b", precio: 50_000, precioConIva: false }, // neto 50.000
  { id: "c", precio: null, precioConIva: true }, // sin precio
];

// ── Precio neto
ok(precioNeto(121_000, true) === 100_000, "precio con IVA → neto");
ok(precioNeto(50_000, false) === 50_000, "precio sin IVA queda igual");
ok(precioNeto(null, true) === 0 && precioNeto(-5, false) === 0, "sin precio / negativo = 0");
ok(precioNeto(100, true) === 82.64, "redondeo a centavos");

// ── Monto fijo por viaje
const r1 = calcularLiquidacion(viajes, { modo: "por_viaje", montoPorViaje: 30_000, adelantos: 10_000 });
ok(r1.cantidadViajes === 3, "cuenta todos los viajes (también los sin precio)");
ok(r1.subtotal === 90_000, "subtotal = 3 × 30.000");
ok(r1.adelantos === 10_000 && r1.total === 80_000, "total = subtotal − adelantos");
ok(r1.detalle.every((d) => d.importe === 30_000), "importe fijo por viaje");

// ── Porcentaje del neto
const r2 = calcularLiquidacion(viajes, { modo: "porcentaje", porcentaje: 15 });
ok(r2.detalle[0].importe === 15_000, "15% de 100.000 neto");
ok(r2.detalle[1].importe === 7_500, "15% de 50.000 (sin IVA)");
ok(r2.detalle[2].importe === 0, "viaje sin precio no suma en %");
ok(r2.subtotal === 22_500 && r2.total === 22_500 && r2.adelantos === 0, "adelantos por defecto 0");
const r3 = calcularLiquidacion([{ id: "x", precio: 33_333, precioConIva: true }], { modo: "porcentaje", porcentaje: 12.5 });
ok(r3.total === 3443.49, `redondeo % sobre neto redondeado (${r3.total})`);
ok(calcularLiquidacion([], { modo: "por_viaje", montoPorViaje: 1000 }).total === 0, "sin viajes = 0");
// Suma con decimales: no arrastra error de coma flotante
const r4 = calcularLiquidacion(
  Array.from({ length: 10 }, (_, i) => ({ id: String(i), precio: 0.1, precioConIva: false })),
  { modo: "porcentaje", porcentaje: 100 }
);
ok(r4.subtotal === 1, `suma 10 × 0,10 = 1 exacto (${r4.subtotal})`);

// ── Errores de cálculo
lanza(() => calcularLiquidacion(viajes, { modo: "por_viaje", montoPorViaje: null }), /Monto por viaje/, "monto fijo faltante");
lanza(() => calcularLiquidacion(viajes, { modo: "por_viaje", montoPorViaje: -1 }), /Monto por viaje/, "monto negativo");
lanza(() => calcularLiquidacion(viajes, { modo: "porcentaje", porcentaje: 101 }), /Porcentaje/, "porcentaje > 100");
lanza(() => calcularLiquidacion(viajes, { modo: "porcentaje", porcentaje: NaN }), /Porcentaje/, "porcentaje NaN");
lanza(() => calcularLiquidacion(viajes, { modo: "por_viaje", montoPorViaje: 1, adelantos: -5 }), /Adelantos/, "adelantos negativos");
lanza(() => calcularLiquidacion(viajes, { modo: "por_viaje", montoPorViaje: 1000, adelantos: 5000 }), /superan/, "adelantos mayores al subtotal");
lanza(() => calcularLiquidacion(viajes, { modo: "otro" as "por_viaje" }), /Modo/, "modo inválido");

// ── Fechas
ok(parseFechaDia("2026-11-30")?.toISOString() === "2026-11-30T00:00:00.000Z", "fecha YYYY-MM-DD a UTC");
ok(parseFechaDia("2026-02-30") === null, "fecha imposible");
ok(parseFechaDia("30/11/2026") === null && parseFechaDia(123) === null, "formato inválido");
const rg = rangoPeriodo(parseFechaDia("2026-11-01")!, parseFechaDia("2026-11-30")!);
ok(rg.lt.toISOString() === "2026-12-01T00:00:00.000Z", "hasta inclusivo (lt = día siguiente)");

// ── Validación de entrada (servidor)
const base = { empleadoId: "ck1", desde: "2026-11-01", hasta: "2026-11-30", viajeIds: ["v1", "v2", "v1"], modo: "por_viaje", montoPorViaje: "25000", adelantos: "" };
const v1 = validarEntradaLiquidacion(base);
ok("ok" in v1 && v1.ok.viajeIds.length === 2, "dedup de viajeIds");
ok("ok" in v1 && v1.ok.params.montoPorViaje === 25_000 && v1.ok.params.porcentaje === null && v1.ok.params.adelantos === 0, "parsea strings y anula el % en modo fijo");
ok("error" in validarEntradaLiquidacion({ ...base, viajeIds: [] }), "sin viajes → error");
ok("error" in validarEntradaLiquidacion({ ...base, viajeIds: ["a b"] }), "id con caracteres raros → error");
ok("error" in validarEntradaLiquidacion({ ...base, hasta: "2026-10-01" }), "hasta < desde → error");
ok("error" in validarEntradaLiquidacion({ ...base, empleadoId: { $ne: null } }), "empleadoId objeto → error");
ok("error" in validarEntradaLiquidacion({ ...base, montoPorViaje: "abc" }), "monto no numérico → error");
ok("error" in validarEntradaLiquidacion({ ...base, viajeIds: Array.from({ length: 501 }, (_, i) => `v${i}`) }), "más de 500 viajes → error");
ok("error" in validarEntradaLiquidacion(null), "body null → error");
const vp = validarParams({ modo: "porcentaje", porcentaje: "12,5", montoPorViaje: "999" });
ok("params" in vp && vp.params.porcentaje === 12.5 && vp.params.montoPorViaje === null, "% con coma decimal y descarta monto fijo");
ok("error" in validarParams({ modo: "porcentaje", porcentaje: "" }), "% vacío → error");

// ── Adelantos sugeridos (gastos del empleado sin descontar)
ok("ok" in v1 && v1.ok.adelantoGastoIds.length === 0, "sin adelantoGastoIds → lista vacía");
const va = validarEntradaLiquidacion({ ...base, adelantoGastoIds: ["g1", "g2", "g1"] });
ok("ok" in va && va.ok.adelantoGastoIds.join(",") === "g1,g2", "adelantoGastoIds deduplicados");
ok("error" in validarEntradaLiquidacion({ ...base, adelantoGastoIds: "g1" }), "adelantoGastoIds no array → error");
ok("error" in validarEntradaLiquidacion({ ...base, adelantoGastoIds: ["a b"] }), "adelantoGastoIds con id raro → error");
ok(sumarAdelantos([{ monto: 10_000.105 }, { monto: 5_000 }, { monto: -3 }, { monto: NaN }]) === 15_000.11, "suma de adelantos redondea e ignora inválidos");
ok(sumarAdelantos([]) === 0, "sin adelantos = 0");

// ── Pagar recalcula: aviso si el total cambió respecto del borrador
ok(avisoRecalculo(100_000, 100_000) === null, "mismo total → sin aviso");
ok(avisoRecalculo(100_000, 100_000.004) === null, "diferencia de redondeo → sin aviso");
const aviso = avisoRecalculo(100_000, 110_000);
ok(!!aviso && aviso.includes("+") && aviso.includes("nuevo total"), "total mayor → aviso con diferencia positiva");
ok((avisoRecalculo(100_000, 90_000) ?? "").includes("−"), "total menor → aviso con diferencia negativa");
// Escenario: borrador con precio viejo, se corrige el precio de un viaje antes de pagar.
const borrador = calcularLiquidacion([{ id: "a", precio: 121_000, precioConIva: true }], { modo: "porcentaje", porcentaje: 10, adelantos: 1_000 });
const alPagar = calcularLiquidacion([{ id: "a", precio: 242_000, precioConIva: true }], { modo: "porcentaje", porcentaje: 10, adelantos: 1_000 });
ok(borrador.total === 9_000 && alPagar.total === 19_000, "recalcular con precio actual cambia el total");
ok(!!avisoRecalculo(borrador.total, alPagar.total), "y genera aviso");
lanza(
  () => calcularLiquidacion([{ id: "a", precio: 12_100, precioConIva: true }], { modo: "porcentaje", porcentaje: 10, adelantos: 5_000 }),
  /adelantos superan/,
  "si al bajar el precio los adelantos superan el monto, no se puede pagar"
);

// ── Km actual del vehículo
ok(parseKm("") === null && parseKm(null) === null && parseKm(undefined) === null, "km vacío → null");
ok(parseKm("120.000") === 120_000 && parseKm(" 5 ") === 5 && parseKm(0) === 0, "km con separador de miles / espacios");
ok(parseKm("12,5") === undefined && parseKm(-1) === undefined && parseKm("abc") === undefined, "km inválido");
ok(parseKm(20_000_000) === undefined, "km por encima del máximo");

// ── Mantenimiento: semáforo
const hoy = new Date("2026-12-03T15:00:00Z");
ok(estadoProximo({ proximaFecha: "2026-12-01" }, null, hoy).estado === "vencido", "fecha pasada → vencido");
ok(estadoProximo({ proximaFecha: "2026-12-18" }, null, hoy).estado === "proximo", "a 15 días → próximo");
ok(estadoProximo({ proximaFecha: "2026-12-19" }, null, hoy).estado === "ok", "a 16 días → al día");
ok(estadoProximo({ proximoKm: 100_000 }, 99_000, hoy).estado === "proximo", "a 1000 km → próximo");
ok(estadoProximo({ proximoKm: 100_000 }, 98_999, hoy).estado === "ok", "a 1001 km → al día");
ok(estadoProximo({ proximoKm: 100_000 }, 100_500, hoy).estado === "vencido", "km pasado → vencido");
ok(estadoProximo({ proximoKm: 100_000 }, null, hoy).estado === "sin_dato", "sin km actual → sin dato");
ok(estadoProximo({ proximoKm: 200_000, proximaFecha: "2026-11-01" }, 10_000, hoy).estado === "vencido", "gana el peor (fecha vencida)");
ok(estadoProximo({}, 10_000, hoy).estado === "sin_dato", "sin próximo → sin dato");
const pend = pendientesPorTipo([
  { id: "1", tipo: "service", fecha: "2026-01-01", proximoKm: 50_000, proximaFecha: null },
  { id: "2", tipo: "service", fecha: "2026-06-01", proximoKm: 80_000, proximaFecha: null },
  { id: "3", tipo: "frenos", fecha: "2026-03-01", proximoKm: null, proximaFecha: null },
  { id: "4", tipo: "aceite", fecha: "2026-03-01", proximoKm: null, proximaFecha: "2027-01-01" },
]);
ok(pend.map((p) => p.id).sort().join(",") === "2,4", "pendientes: último por tipo y solo con próximo");

// ── Mantenimiento: validación
const mb = { vehiculoId: "veh1", fecha: "2026-12-01", tipo: "service", km: "120000", costo: "250000", proximoKm: "140000", proximaFecha: "2027-06-01", registrarGasto: true };
const m1 = validarEntradaMantenimiento(mb);
ok("ok" in m1 && m1.ok.km === 120_000 && m1.ok.costo === 250_000 && m1.ok.registrarGasto, "mantenimiento válido");
ok("error" in validarEntradaMantenimiento({ ...mb, tipo: "pintura" }), "tipo inválido");
ok("error" in validarEntradaMantenimiento({ ...mb, proximoKm: "100000" }), "próximo km ≤ km");
ok("error" in validarEntradaMantenimiento({ ...mb, km: "12.5" }), "km no entero");
ok("error" in validarEntradaMantenimiento({ ...mb, proximaFecha: "2026-11-01" }), "próxima fecha anterior");
ok("error" in validarEntradaMantenimiento({ ...mb, costo: "" }), "registrar gasto sin costo");
ok("ok" in validarEntradaMantenimiento({ ...mb, costo: "", registrarGasto: false, proximaFecha: "" }), "sin costo ni gasto ni próxima fecha");
ok("error" in validarEntradaMantenimiento({ ...mb, proveedor: "x".repeat(201) }), "proveedor demasiado largo");

// ── Gastos: validación del PATCH
const g1 = validarCambiosGasto({ fecha: "2026-12-01", descripcion: " Gasoil ", monto: "1500,5", tipo: "COMBUSTIBLE", nroComprobante: "", vehiculoId: "", empleadoId: "emp_1" });
ok("ok" in g1 && g1.ok.monto === 1500.5 && g1.ok.descripcion === "Gasoil" && g1.ok.nroComprobante === null && g1.ok.vehiculoId === null && g1.ok.empleadoId === "emp_1" && g1.ok.fecha?.toISOString() === "2026-12-01T00:00:00.000Z", "gasto válido");
ok("ok" in validarCambiosGasto({}) && Object.keys((validarCambiosGasto({}) as { ok: object }).ok).length === 0, "PATCH vacío no cambia nada");
ok("error" in validarCambiosGasto(null), "body nulo");
ok("error" in validarCambiosGasto({ monto: "0" }), "monto 0");
ok("error" in validarCambiosGasto({ monto: "-5" }), "monto negativo");
ok("error" in validarCambiosGasto({ monto: "abc" }), "monto no numérico");
ok("error" in validarCambiosGasto({ monto: "" }), "monto vacío");
ok("error" in validarCambiosGasto({ fecha: "2026-02-30" }), "fecha inexistente");
ok("error" in validarCambiosGasto({ fecha: "01/12/2026" }), "fecha en otro formato");
ok("error" in validarCambiosGasto({ descripcion: "   " }), "descripción vacía");
ok("error" in validarCambiosGasto({ tipo: "VIAJE" }), "tipo inválido");
ok("error" in validarCambiosGasto({ empleadoId: "x y" }), "empleadoId con caracteres inválidos");
ok("error" in validarCambiosGasto({ empleadoId: 5 }), "empleadoId no string");

console.log(fallas ? `\n${fallas} FALLAS` : "\nTodo OK");
process.exit(fallas ? 1 : 0);
