// Tests puros (sin red ni base) de la planilla de seguros: semáforo de vehículos, ART/AP de choferes,
// contadores para la home, CSV y resumen para WhatsApp.
// Uso: npx tsx scripts/test-seguros.mts
import { estadoSeguro } from "../lib/documento-vehiculo";
import {
  apVigente,
  cobertura,
  contarResumen,
  esChofer,
  filaVehiculo,
  montoSeguro,
  ordenarPorEstado,
  peorEstado,
  planillaCSV,
  textoResumen,
  type FilaChofer,
} from "../lib/seguros-calculo";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};

const AHORA = new Date("2026-12-05T15:00:00Z");
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const V = { id: "v1", patente: "AA123BB", tipo: "Tractor", marca: "Scania", modelo: "G410", anio: 2018, ciaSeguro: "La Segunda" };
const fila = (docs: Parameters<typeof estadoSeguro>[0], poliza: { numero: string | null; desde: Date | null } | null = null, pagoViejo: Date | null = null) =>
  filaVehiculo(V, estadoSeguro(docs, V.ciaSeguro, pagoViejo, AHORA), poliza, AHORA);

const poliza = (hasta: string) => ({ id: "p", tipo: "seguro_vehiculo", vencimiento: d(hasta), fecha: d("2026-06-01"), emisor: "La Segunda", numero: "123456" });
const cupon = (id: string, vence: string, monto = 100_000) => ({ id, tipo: "cupon_seguro", vencimiento: d(vence), monto });
const pago = (id: string, fecha: string, monto: number | null = 100_000) => ({ id, tipo: "pago_seguro", vencimiento: null, fecha: d(fecha), monto });

// ── Vehículos
{
  const f = fila([]);
  ok(f.estado === "sin_datos", "sin documentos → sin datos");
  ok(f.compania === "La Segunda", "sin póliza usa la compañía de la ficha");
  ok(f.ultimoPago === null && f.proxCuota === null, "sin pagos ni cuotas");
}
{
  const f = fila([poliza("2027-06-01"), cupon("c1", "2026-11-10"), cupon("c2", "2026-12-10"), cupon("c3", "2027-01-10"), pago("x1", "2026-11-08")], { numero: "123456", desde: d("2026-06-01") });
  ok(f.estado === "por_vencer" && /Cuota vence en 5 d/.test(f.detalle), `cuota que vence en 5 d → vence pronto (${f.detalle})`);
  ok(f.proxCuota?.vence.startsWith("2026-12-10") === true, "próxima cuota = primera sin pagar");
  ok(f.ultimoPago?.fecha.startsWith("2026-11-08") === true && f.ultimoPago.monto === 100_000, "último pago con fecha e importe");
  ok(f.poliza === "123456" && f.vigenciaDesde?.startsWith("2026-06-01") === true && f.vigenciaHasta?.startsWith("2027-06-01") === true, "nº de póliza y vigencia");
}
{
  const f = fila([poliza("2027-06-01"), cupon("c1", "2026-11-10"), cupon("c2", "2027-01-10"), pago("x1", "2026-11-08")]);
  ok(f.estado === "al_dia", "cuota vencida pagada y próxima lejos → al día");
}
{
  const f = fila([poliza("2027-06-01"), cupon("c1", "2026-10-10"), cupon("c2", "2026-11-10"), cupon("c3", "2027-01-10"), pago("x1", "2026-10-09")]);
  ok(f.estado === "vencido", "cuota vencida sin pago → vencido");
  ok(/1 cuota vencida sin pago/.test(f.detalle) && /10\/11\/2026/.test(f.detalle), `detalle de la impaga (${f.detalle})`);
  ok(f.proxCuota !== null && f.proxCuota.dias < 0, "próx. cuota con días negativos");
}
{
  const f = fila([poliza("2026-12-01"), cupon("c1", "2027-01-10")]);
  ok(f.estado === "vencido" && /Póliza vencida/.test(f.detalle), "póliza vencida manda aunque las cuotas estén bien");
}
{
  const f = fila([poliza("2026-12-30"), cupon("c1", "2027-02-10")]);
  ok(f.estado === "por_vencer" && /vence en 25 d/.test(f.detalle), `póliza que vence en 25 d → vence pronto (${f.detalle})`);
}
{
  const f = fila([poliza("2027-01-05"), cupon("c1", "2027-02-10")]);
  ok(f.estado === "al_dia", "póliza que vence en 31 d → al día");
}
{
  const f = fila([poliza("2027-06-01")]);
  ok(f.estado === "sin_datos" && /faltan los cupones/.test(f.detalle), "póliza vigente sin cupones → sin datos");
}
{
  const f = fila([cupon("c1", "2026-11-01")]);
  ok(f.estado === "vencido", "sin póliza pero con cuota impaga → vencido");
}
{
  const f = fila([poliza("2027-06-01"), cupon("c1", "2026-11-10"), cupon("c2", "2027-01-10")], null, d("2026-11-09"));
  ok(f.estado === "al_dia" && f.ultimoPago?.monto === null, "pago declarado en la ficha (campo viejo) cuenta como pago");
}

// ── Cobertura ART / AP
{
  const c = cobertura([], "seguro_ap", AHORA);
  ok(c.estado === "sin_datos" && !apVigente(c), "sin AP → sin datos y no vigente");
  const c2 = cobertura([{ id: "a", vencimiento: d("2026-11-30"), emisor: "Sancor" }, { id: "b", vencimiento: d("2027-11-30"), emisor: "Federación Patronal", numero: "9" }], "seguro_ap", AHORA);
  ok(c2.estado === "al_dia" && c2.documentoId === "b" && c2.compania === "Federación Patronal", "manda la de vencimiento más lejano");
  const c3 = cobertura([{ id: "a", vencimiento: d("2026-11-30") }], "seguro_ap", AHORA);
  ok(c3.estado === "vencido" && !apVigente(c3), "AP vencida → no vigente");
  const c4 = cobertura([{ id: "a", vencimiento: d("2026-12-20") }], "art", AHORA);
  ok(c4.estado === "por_vencer" && apVigente(c4), "vence en 15 d → vence pronto (sigue cubriendo)");
  const c5 = cobertura([{ id: "a", vencimiento: d("2026-12-05") }], "seguro_ap", AHORA);
  ok(c5.estado === "por_vencer" && c5.dias === 0, "vence hoy → todavía cubre");
  const c6 = cobertura([{ id: "a", vencimiento: null }], "seguro_ap", AHORA);
  ok(c6.estado === "sin_datos", "AP sin fecha → sin datos");
}

// ── Choferes
ok(esChofer({ categoria: null, vehiculoId: null, acopladoId: null }), "sin categoría cuenta como chofer");
ok(esChofer({ categoria: "Administrativo", vehiculoId: "x", acopladoId: null }), "con vehículo asignado es chofer");
ok(!esChofer({ categoria: "Administrativo", vehiculoId: null, acopladoId: null }), "administrativo sin vehículo no es chofer");
ok(esChofer({ categoria: "Conductor de camión", vehiculoId: null, acopladoId: null }), "categoría conductor");
ok(peorEstado("al_dia", "sin_datos", "por_vencer") === "por_vencer" && peorEstado("al_dia", "vencido") === "vencido" && peorEstado() === "al_dia", "peor estado");

// ── Resumen, orden, CSV y WhatsApp
const vs = [
  fila([poliza("2027-06-01"), cupon("c1", "2027-01-10")]),
  { ...fila([poliza("2026-12-01")], { numero: "123456", desde: d("2026-06-01") }), id: "v2", patente: "AB000CD" },
  { ...fila([]), id: "v3", patente: "AC111EF" },
  { ...fila([poliza("2026-12-20"), cupon("c1", "2027-01-10")]), id: "v4", patente: "AD222GH" },
];
const ch: FilaChofer[] = [
  { id: "e1", nombre: "Pérez, Juan", cuit: "20-11111111-1", art: cobertura([{ id: "a", vencimiento: d("2027-03-01") }], "art", AHORA), ap: cobertura([], "seguro_ap", AHORA), estado: "vencido" },
  { id: "e2", nombre: "Gómez; Ana", cuit: null, art: cobertura([], "art", AHORA), ap: cobertura([{ id: "b", vencimiento: d("2027-03-01"), emisor: "Sancor" }], "seguro_ap", AHORA), estado: "sin_datos" },
  { id: "e3", nombre: "Díaz, Luis", cuit: null, art: cobertura([{ id: "a", vencimiento: d("2027-03-01") }], "art", AHORA), ap: cobertura([{ id: "c", vencimiento: d("2026-10-01") }], "seguro_ap", AHORA), estado: "vencido" },
];
const r = contarResumen(vs, ch);
ok(r.vencidos === 1 && r.porVencer === 1 && r.sinDatos === 1 && r.choferesSinAP === 2, `contadores ${JSON.stringify(r)}`);
const ord = ordenarPorEstado(vs, (v) => v.patente);
ok(ord.map((v) => v.estado).join(",") === "vencido,por_vencer,sin_datos,al_dia", "orden por gravedad");

const csv = planillaCSV(ord, ch, AHORA);
const lineas = csv.split("\r\n");
ok(csv.startsWith("﻿"), "CSV con BOM para Excel");
ok(lineas.some((l) => l.startsWith("Patente;Tipo;Marca y modelo")), "encabezado de vehículos");
ok(lineas.some((l) => l.startsWith("AB000CD;Tractor;Scania G410;2018;La Segunda;123456;01/06/2026;01/12/2026;")), "renglón con póliza y vigencia");
ok(lineas.some((l) => l.startsWith('"Gómez; Ana";')), "escapa el separador");
ok(lineas.some((l) => l.startsWith("Pérez, Juan;20-11111111-1;01/03/2027;Al día;;;;Sin AP")), "chofer sin AP en la planilla");
{
  const f = fila([poliza("2027-06-01"), cupon("c1", "2026-11-10", 1234.5), cupon("c2", "2027-01-10", 1234.5), pago("x1", "2026-11-08", 1234.5)]);
  ok(planillaCSV([f], [], AHORA).includes(";08/11/2026;1234,5;Al día;"), "importe con coma decimal");
}

const txt = textoResumen(ord, ch, AHORA);
ok(txt.startsWith("*Seguros Oro Blanco — 5/12/2026*") || txt.startsWith("*Seguros Oro Blanco — 05/12/2026*"), "título con fecha");
ok(/\*Vencido \(1\)\*\n• AB000CD/.test(txt), "lista lo vencido");
ok(/\*Vence pronto \(1\)\*\n• AD222GH/.test(txt), "lista lo que vence pronto");
ok(/Choferes sin seguro AP vigente \(2\)/.test(txt) && /Díaz, Luis \(venció/.test(txt), "choferes sin AP con fecha de vencida");
ok(/Choferes sin ART vigente \(1\)\*\n• Gómez; Ana/.test(txt), "choferes sin ART");
ok(!txt.includes("AA123BB"), "no menciona los que están al día");
ok(textoResumen([vs[0]], [], AHORA).includes("Todo al día."), "todo al día");

// ── Importe del pago de AP (antes "1500.50" quedaba en 150050)
const eq = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (${JSON.stringify(a)})`);
eq(montoSeguro("1500.50"), 1500.5, "1500.50 → 1500,5");
eq(montoSeguro("1.500,50"), 1500.5, "1.500,50 → 1500,5");
eq(montoSeguro("1.500"), 1500, "1.500 → 1500 (miles)");
eq(montoSeguro("$ 25.000"), 25000, "$ 25.000 → 25000");
eq(montoSeguro("1500"), 1500, "1500");
eq(montoSeguro(1500.5), 1500.5, "número tal cual");
eq(montoSeguro(""), null, "vacío → null");
eq(montoSeguro(null), null, "null → null");
eq(montoSeguro("abc"), "invalido", "texto → inválido");
eq(montoSeguro("-5"), "invalido", "negativo → inválido");
eq(montoSeguro("1.500.50"), "invalido", "puntos mezclados → inválido");

console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTodo OK");
process.exit(fallas ? 1 : 0);
