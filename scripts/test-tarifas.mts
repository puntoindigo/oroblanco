// Tests puros (sin red ni base) del tarifario, la validación del formulario público y las métricas.
// Uso: npx tsx scripts/test-tarifas.mts
import {
  coincidenciaLugar,
  digitosTel,
  elegirTarifa,
  metricasPresupuestos,
  normalizarContenedor,
  normalizarTexto,
  validarPresupuestoPublico,
  validarTarifa,
  type TarifaLike,
} from "../lib/tarifas-calculo";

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

// ── Normalización
ok(normalizarTexto("  Rosário (Sta. Fe) ") === "rosario sta fe", "normaliza acentos, signos y espacios");
ok(normalizarTexto("CÓRDOBA") === "cordoba", "mayúsculas con acento");
ok(normalizarTexto(null) === "", "null → vacío");
ok(normalizarContenedor("40' HC") === "40HC", "40' HC → 40HC");
ok(normalizarContenedor("40hq") === "40HC", "40HQ → 40HC");
ok(normalizarContenedor("20") === "20DV", "20 → 20DV");
ok(normalizarContenedor("40 STD") === "40DV", "40 STD → 40DV");
ok(normalizarContenedor("") === "", "vacío");
ok(coincidenciaLugar("Rosario", "rosario") === 2, "lugar igual");
ok(coincidenciaLugar("Rosario", "Rosario, Santa Fe") === 1, "lugar contenido");
ok(coincidenciaLugar("Rosa", "Rosario") === 0, "no coincide por prefijo");
ok(digitosTel("+54 (341) 555-0000") === "543415550000", "dígitos de teléfono");

// ── Elección de tarifa
const d = (s: string) => new Date(`${s}T00:00:00-03:00`);
const base = { precioConIva: false, vigenteHasta: null, activo: true, tipoContenedor: null, tipoCarga: null };
const tarifas: TarifaLike[] = [
  { ...base, id: "gen", origen: "Rosario", destino: "TPR", precio: 100, vigenteDesde: d("2026-01-01") },
  { ...base, id: "gen-nueva", origen: "rosario", destino: "tpr", precio: 110, vigenteDesde: d("2026-06-01") },
  { ...base, id: "40hc", origen: "Rosario", destino: "TPR", tipoContenedor: "40HC", precio: 150, vigenteDesde: d("2026-01-01") },
  { ...base, id: "40hc-ref", origen: "Rosario", destino: "TPR", tipoContenedor: "40HC", tipoCarga: "Refrigerada", precio: 180, vigenteDesde: d("2026-01-01") },
  { ...base, id: "vencida", origen: "Rosario", destino: "Córdoba", precio: 50, vigenteDesde: d("2025-01-01"), vigenteHasta: d("2025-12-31") },
  { ...base, id: "inactiva", origen: "Rosario", destino: "Santa Fe", precio: 70, vigenteDesde: d("2025-01-01"), activo: false },
  { ...base, id: "futura", origen: "Rosario", destino: "Paraná", precio: 90, vigenteDesde: d("2027-01-01") },
  { ...base, id: "contenida", origen: "Rosario", destino: "San Lorenzo", precio: 60, vigenteDesde: d("2026-01-01") },
  { ...base, id: "exacta", origen: "Rosario, Santa Fe", destino: "San Lorenzo", precio: 65, vigenteDesde: d("2026-01-01") },
];
const hoy = d("2026-12-03");
const elegir = (q: Partial<Parameters<typeof elegirTarifa>[1]>) =>
  elegirTarifa(tarifas, { origen: "Rosario", destino: "TPR", fecha: hoy, ...q })?.id ?? null;

ok(elegir({}) === "gen-nueva", "sin contenedor: genérica más reciente");
ok(elegir({ fecha: d("2026-03-01") }) === "gen", "antes de la nueva vigencia: genérica vieja");
ok(elegir({ tipoContenedor: "40' hc" }) === "40hc", "contenedor exacto gana a la genérica");
ok(elegir({ tipoContenedor: "40HC", tipoCarga: "refrigerada" }) === "40hc-ref", "contenedor + carga gana");
ok(elegir({ tipoContenedor: "20DV", tipoCarga: "Refrigerada" }) === "gen-nueva", "contenedor distinto: cae a comodín");
ok(elegir({ origen: "ROSARIO", destino: "tpr" }) === "gen-nueva", "insensible a mayúsculas");
ok(elegir({ destino: "Córdoba" }) === null, "tarifa vencida no aplica");
ok(elegir({ destino: "Cordoba", fecha: d("2025-12-31") }) === "vencida", "vigenteHasta inclusive (sin acento)");
ok(elegir({ destino: "Santa Fe" }) === null, "tarifa inactiva no aplica");
ok(elegir({ destino: "Paraná" }) === null, "tarifa futura no aplica");
ok(elegir({ origen: "Rosario, Santa Fe", destino: "San Lorenzo" }) === "exacta", "coincidencia exacta gana a contenida");
ok(elegir({ origen: "Rosario centro", destino: "San Lorenzo" }) === "contenida", "coincidencia por contención");
ok(elegir({ origen: "Buenos Aires" }) === null, "sin tarifa");

// ── Validación de tarifa
const t = validarTarifa({ origen: " Rosario ", destino: "TPR", precio: "1500.555", vigenteDesde: "2026-01-01", tipoContenedor: "40hq" });
ok(t.origen === "Rosario" && t.precio === 1500.56 && t.tipoContenedor === "40HC" && t.activo, "tarifa válida normalizada");
lanza(() => validarTarifa({ origen: "R", destino: "T", precio: 0, vigenteDesde: "2026-01-01" }), /Precio/, "precio 0");
lanza(() => validarTarifa({ origen: "", destino: "T", precio: 1, vigenteDesde: "2026-01-01" }), /Origen/, "sin origen");
lanza(() => validarTarifa({ origen: "R", destino: "T", precio: 1, vigenteDesde: "ayer" }), /Vigente desde/, "fecha inválida");
lanza(
  () => validarTarifa({ origen: "R", destino: "T", precio: 1, vigenteDesde: "2026-02-01", vigenteHasta: "2026-01-01" }),
  /anterior/,
  "hasta < desde"
);

// ── Validación del formulario público
const okBody = { nombre: "Ana", telefono: "341 555-0000", origen: "Rosario", destino: "TPR", tipoCarga: "Contenedor" };
const p = validarPresupuestoPublico({ ...okBody, email: "a@b.com", peso: "12,5", mensaje: "hola" });
ok(p.peso === 12.5 && p.email === "a@b.com" && p.empresa === null, "presupuesto válido");
lanza(() => validarPresupuestoPublico({ ...okBody, telefono: "abc" }), /Teléfono/, "teléfono con letras");
lanza(() => validarPresupuestoPublico({ ...okBody, telefono: "12" }), /Teléfono/, "teléfono corto");
lanza(() => validarPresupuestoPublico({ ...okBody, email: "no-es-mail" }), /Email/, "email inválido");
lanza(() => validarPresupuestoPublico({ ...okBody, peso: "1e9" }), /Peso/, "peso fuera de rango");
lanza(() => validarPresupuestoPublico({ ...okBody, peso: "pesado" }), /Peso/, "peso no numérico");
lanza(() => validarPresupuestoPublico({ ...okBody, nombre: "x".repeat(201) }), /200/, "nombre > 200");
lanza(() => validarPresupuestoPublico({ ...okBody, mensaje: "x".repeat(2001) }), /2000/, "mensaje > 2000");
lanza(() => validarPresupuestoPublico({ ...okBody, origen: { $gt: "" } }), /Origen inválido/, "objeto en vez de string");
lanza(() => validarPresupuestoPublico({ ...okBody, tipoCarga: undefined }), /Falta/, "falta tipo de carga");
lanza(() => validarPresupuestoPublico([]), /inválidos/, "body array");

// ── Métricas
const c = new Date("2026-12-01T10:00:00Z");
const m = metricasPresupuestos([
  { estado: "PRESUPUESTO", createdAt: c, respondidoAt: null },
  { estado: "PENDIENTE", createdAt: c, respondidoAt: new Date(c.getTime() + 2 * 3_600_000) },
  { estado: "COBRADO", createdAt: c, respondidoAt: new Date(c.getTime() + 4 * 3_600_000) },
  { estado: "CANCELADO", createdAt: c, respondidoAt: new Date(c.getTime() + 6 * 3_600_000) },
]);
ok(m.total === 4 && m.convertidos === 2 && m.descartados === 1 && m.abiertos === 1, "conteos de métricas");
ok(Math.abs((m.tasa ?? 0) - 2 / 3) < 1e-9, "tasa = convertidos / cerrados");
ok(m.horasRespuesta === 4, "tiempo medio de respuesta en horas");
ok(metricasPresupuestos([]).tasa === null, "sin datos: tasa null");

console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTodo ok");
process.exit(fallas ? 1 : 0);
