// Tests puros (sin red ni base) de lib/reportes-calculo.ts: mes, CSV seguro, Libro IVA y resumen mensual.
// Uso: npx tsx scripts/test-reportes.mts
import {
  armarCsv, armarLibroIva, BOM, calcularMargen, celdaCsv, comprobanteLabel, csvLibroIva, csvViajes, esHomologacion,
  facturadoMes, fechaCsv, gastosPorCategoria, mesActual, mesAnterior, mesSiguiente, nombreArchivo, nombreMes,
  numeroCsv, parseMes, posicionIva, rangoMes, topClientes, viajesPorEstado, type FacturaIva,
  csvPlata, nombrePeriodo, parsePeriodo, rangoPeriodo,
} from "../lib/reportes-calculo";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};
const eq = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (${JSON.stringify(a)})`);

// ── Mes
eq(parseMes("2026-11"), { y: 2026, m: 11, clave: "2026-11" }, "parseMes válido");
for (const malo of ["2026-13", "2026-00", "2026-1", "26-11", "2026-11-01", " 2026-11", "1999-12", "2101-01", "", null, 202611, "2026-11\n"]) {
  ok(parseMes(malo) === null, `parseMes rechaza ${JSON.stringify(malo)}`);
}
const nov = parseMes("2026-11")!;
const r = rangoMes(nov);
eq([r.gte.toISOString(), r.lt.toISOString()], ["2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"], "rangoMes en UTC");
eq(mesAnterior(parseMes("2026-01")!).clave, "2025-12", "mesAnterior cruza año");
eq(mesSiguiente(parseMes("2026-12")!).clave, "2027-01", "mesSiguiente cruza año");
eq(mesActual(new Date("2026-12-01T02:00:00Z")).clave, "2026-11", "mesActual en hora AR (1/12 02:00 UTC = 30/11 23:00 AR)");
eq(mesActual(new Date("2026-12-01T03:00:00Z")).clave, "2026-12", "mesActual en hora AR (1/12 00:00 AR)");
eq(nombreMes(nov), "noviembre 2026", "nombreMes");

// ── CSV
eq(numeroCsv(1234.5), "1234,50", "numeroCsv coma decimal");
eq(numeroCsv(0.005), "0,01", "numeroCsv redondea");
eq(numeroCsv(NaN), "", "numeroCsv NaN vacío");
eq(fechaCsv(new Date(Date.UTC(2026, 10, 5))), "05/11/2026", "fechaCsv");
eq(fechaCsv(null), "", "fechaCsv null");
eq(celdaCsv("=HYPERLINK(\"x\")"), `"'=HYPERLINK(""x"")"`, "celda con = se neutraliza y escapa comillas");
for (const p of ["+1", "-1+2", "@SUM(A1)", "\tx", "\rx"]) ok(celdaCsv(p).startsWith(`"'`), `celda que empieza con ${JSON.stringify(p[0])} lleva '`);
eq(celdaCsv("Hola; mundo"), `"Hola; mundo"`, "celda con ; va entre comillas");
eq(celdaCsv(-1500), `"-1500,00"`, "número negativo NO se neutraliza");
eq(celdaCsv(null), `""`, "null vacío");
eq(celdaCsv("a=b"), `"a=b"`, "= en el medio no se toca");
const csv = armarCsv(["A", "B"], [["x", 1], ["y", 2.5]]);
ok(csv.startsWith(BOM), "CSV con BOM UTF-8");
eq(csv.slice(1), `"A";"B"\r\n"x";"1,00"\r\n"y";"2,50"\r\n`, "CSV separador ; y CRLF");

// ── Libro IVA
const F = (p: Partial<FacturaIva> & { id: string }): FacturaIva => ({
  fecha: new Date(Date.UTC(2026, 10, 10)), tipo: "FAC A", puntoVenta: "3", numero: "1", cuit: "30711111119",
  razonSocial: "Cliente SA", montoNeto: 100, iva: 21, otrosTributos: 0, total: 121, arcaAmbiente: null, ...p,
});
const ventas = [
  F({ id: "a", numero: "2", fecha: new Date(Date.UTC(2026, 10, 12)) }),
  F({ id: "b", numero: "1" }),
  F({ id: "nc", tipo: "NDC A", numero: "1", montoNeto: 50, iva: 10.5, total: 60.5 }),
  F({ id: "h", arcaAmbiente: "homologacion", montoNeto: 1000, iva: 210, total: 1210 }),
  F({ id: "p", numero: "3", arcaAmbiente: "produccion", montoNeto: 200, iva: 42, otrosTributos: 3, total: 245, cuit: "20222222223", razonSocial: "Otro" }),
];
ok(esHomologacion({ arcaAmbiente: "Homologacion " }) && !esHomologacion({ arcaAmbiente: "produccion" }) && !esHomologacion({ arcaAmbiente: null }), "esHomologacion");
eq(comprobanteLabel("3", "12"), "00003-00000012", "comprobanteLabel rellena");
eq(comprobanteLabel("A1", "12"), "A1-00000012", "comprobanteLabel no rellena no numéricos");
const lv = armarLibroIva(ventas);
eq(lv.filas.map((f) => f.id), ["b", "p", "nc", "a"], "libro: sin homologación y ordenado por fecha/tipo/número");
eq(lv.totales, { neto: 350, iva: 73.5, otros: 3, total: 426.5, cantidad: 4 }, "totales: NC resta");
const ncFila = lv.filas.find((f) => f.id === "nc")!;
ok(ncFila.notaCredito && ncFila.total === -60.5 && ncFila.iva === -10.5, "fila NC con importes negativos");
const ncNeg = armarLibroIva([F({ id: "x", tipo: "NDC B", montoNeto: -50, iva: -10.5, total: -60.5 })]);
eq(ncNeg.totales.total, -60.5, "NC ya cargada en negativo no se invierte de nuevo");
const lc = armarLibroIva([F({ id: "c1", montoNeto: 40, iva: 8.4, total: 48.4 }), F({ id: "c2", tipo: "FAC C", montoNeto: 10, iva: 0, total: 10 })]);
eq(posicionIva(lv.totales, lc.totales), { debitoFiscal: 73.5, creditoFiscal: 8.4, saldoTecnico: 65.1 }, "posición IVA: a pagar");
eq(posicionIva(lc.totales, lv.totales).saldoTecnico, -65.1, "posición IVA: saldo a favor negativo");
const csvIva = csvLibroIva(lv);
const lineas = csvIva.slice(1).trim().split("\r\n");
eq(lineas.length, 1 + 4 + 1, "CSV libro: encabezado + filas + total");
ok(lineas[3].includes(`"NDC A"`) && lineas[3].includes(`"-60,50"`), "CSV libro: NC negativa con coma decimal");
ok(lineas[5].includes(`"TOTAL (4 comprobantes)"`) && lineas[5].includes(`"426,50"`), "CSV libro: fila de totales");
const maliciosa = armarLibroIva([F({ id: "m", razonSocial: "=cmd|' /C calc'!A0" })]);
ok(csvLibroIva(maliciosa).includes(`"'=cmd|' /C calc'!A0"`), "CSV libro: razón social con fórmula neutralizada");

// ── Resumen
eq(facturadoMes(ventas), { neto: 350, total: 426.5, cantidad: 4 }, "facturadoMes: NC resta y sin homologación");
eq(facturadoMes([F({ id: "s", montoNeto: 0, iva: 21, total: 121 })]).neto, 100, "facturadoMes: neto derivado si falta");
eq(
  viajesPorEstado([{ estado: "PENDIENTE" }, { estado: "COBRADO" }, { estado: "PENDIENTE" }, { estado: "RARO" }], ["PENDIENTE", "EN_CURSO", "COBRADO"]),
  [{ estado: "PENDIENTE", cantidad: 2 }, { estado: "EN_CURSO", cantidad: 0 }, { estado: "COBRADO", cantidad: 1 }, { estado: "RARO", cantidad: 1 }],
  "viajesPorEstado en orden, con ceros y desconocidos al final"
);
eq(
  gastosPorCategoria([{ tipo: "PEAJE", monto: 10 }, { tipo: "COMBUSTIBLE", monto: 100.1 }, { tipo: "PEAJE", monto: 5.2 }]),
  [{ tipo: "COMBUSTIBLE", monto: 100.1, cantidad: 1 }, { tipo: "PEAJE", monto: 15.2, cantidad: 2 }],
  "gastosPorCategoria agrupa y ordena"
);
const mg = calcularMargen({
  facturadoNeto: 1000,
  gastos: 300, // incluye la liquidación L1 (gasto SUELDO) y el mantenimiento M1
  liquidaciones: [{ total: 200, gastoId: "g1" }, { total: 50, gastoId: null }],
  mantenimientos: [{ costo: 80, gastoId: "g2" }, { costo: 20, gastoId: null }, { costo: null, gastoId: null }],
});
eq(mg, { egresos: 370, liqSinGasto: 50, mantSinGasto: 20, margen: 630, margenPct: 63 }, "margen sin doble conteo");
eq(calcularMargen({ facturadoNeto: 0, gastos: 10, liquidaciones: [], mantenimientos: [] }).margenPct, null, "margen % null sin facturación");
const top = topClientes(ventas, 5);
eq(top.map((t) => [t.cuit, t.total, t.comprobantes]), [["20222222223", 245, 1], ["30711111119", 181.5, 3]], "topClientes por CUIT, NC resta, sin homologación");
eq(topClientes(ventas, 1).length, 1, "topClientes respeta n");

// ── Viajes
const cv = csvViajes(
  [{
    fecha: new Date(Date.UTC(2026, 10, 3)), estado: "COBRADO", cliente: "+Cliente", cuitCliente: "30-1", origen: "Rosario",
    destino: "TPR", tipoCarga: "Contenedor", contenedorNum: "MSCU1234567", tipoContenedor: "40HC", booking: null, armador: "MSC",
    chofer: "Pérez, Juan", vehiculo: "AB123CD", precio: 121000, precioConIva: true, nroRemito: "-5", facturas: ["FAC A 3-1", "NDC A 3-1"],
  }, {
    fecha: null, estado: "PENDIENTE", cliente: "X", cuitCliente: null, origen: "a", destino: "b", tipoCarga: "c", contenedorNum: null,
    tipoContenedor: null, booking: null, armador: null, chofer: null, vehiculo: null, precio: null, precioConIva: true, nroRemito: null, facturas: [],
  }],
  { COBRADO: "Cobrado" }
);
const lv2 = cv.slice(1).trim().split("\r\n");
eq(lv2.length, 3, "CSV viajes: encabezado + 2 filas");
ok(lv2[1].startsWith(`"03/11/2026";"Cobrado";"'+Cliente"`), "CSV viajes: fecha, estado con label, cliente neutralizado");
ok(lv2[1].includes(`"121000,00";"Sí";"100000,00";"'-5";"FAC A 3-1 / NDC A 3-1"`), "CSV viajes: precio, neto y remito neutralizado");
ok(lv2[2].includes(`"PENDIENTE"`) && lv2[2].endsWith(`"";"";"";"";""`), "CSV viajes: sin precio deja vacío");
eq(nombreArchivo("Libro IVA ventas 2026-11\"; x"), "libro-iva-ventas-2026-11-x", "nombreArchivo seguro");

// ── Plata: período y CSV
eq(parsePeriodo("semana"), "semana", "parsePeriodo válido");
eq(parsePeriodo("cualquiera"), "mes", "parsePeriodo default mes");
eq(parsePeriodo(undefined), "mes", "parsePeriodo sin valor");
const iso = (x: { gte: Date; lt: Date }) => [x.gte.toISOString().slice(0, 10), x.lt.toISOString().slice(0, 10)];
const sab = new Date("2026-12-05T15:00:00Z"); // sábado 5/12 (AR)
eq(iso(rangoPeriodo("hoy", sab)), ["2026-12-05", "2026-12-06"], "rangoPeriodo hoy");
eq(iso(rangoPeriodo("semana", sab)), ["2026-11-30", "2026-12-07"], "rangoPeriodo semana: lunes a domingo, cruza mes");
eq(iso(rangoPeriodo("semana", new Date("2026-12-07T12:00:00Z"))), ["2026-12-07", "2026-12-14"], "rangoPeriodo semana en lunes");
eq(iso(rangoPeriodo("semana", new Date("2026-12-07T02:00:00Z"))), ["2026-11-30", "2026-12-07"], "rangoPeriodo semana: lunes 02:00 UTC es domingo AR");
eq(iso(rangoPeriodo("mes", sab)), ["2026-12-01", "2027-01-01"], "rangoPeriodo mes");
eq(iso(rangoPeriodo("mes-anterior", new Date("2027-01-10T12:00:00Z"))), ["2026-12-01", "2027-01-01"], "rangoPeriodo mes anterior cruza año");
eq(iso(rangoPeriodo("anio", sab)), ["2026-01-01", "2027-01-01"], "rangoPeriodo año");
eq(iso(rangoPeriodo("hoy", new Date("2027-01-01T01:00:00Z"))), ["2026-12-31", "2027-01-01"], "rangoPeriodo hoy en hora AR");
eq(nombrePeriodo("semana", sab), "semana del 30/11", "nombrePeriodo semana");
eq(nombrePeriodo("mes-anterior", sab), "noviembre 2026", "nombrePeriodo mes anterior");
eq(nombrePeriodo("anio", sab), "2026", "nombrePeriodo año");
const cp = csvPlata(
  [
    { fecha: new Date("2026-12-03T00:00:00Z"), concepto: "Gasto", comprobante: "Peaje", detalle: "=peaje", importe: -1500 },
    { fecha: new Date("2026-12-01T00:00:00Z"), concepto: "Factura", comprobante: "A 00003-00000171", detalle: "FC SA", importe: 1694000 },
  ],
  { facturado: 1694000, cobrado: 0, porCobrar: 2000000, gastos: 1500, margen: 1398500 }
);
const lp = cp.slice(1).trim().split("\r\n");
ok(cp.startsWith(BOM), "CSV plata: BOM");
ok(lp[1].startsWith(`"01/12/2026";"Factura"`) && lp[2].startsWith(`"03/12/2026";"Gasto"`), "CSV plata: ordenado por fecha");
ok(lp[2].includes(`"'=peaje";"-1500,00"`), "CSV plata: detalle neutralizado, gasto negativo");
ok(lp.some((l) => l.includes(`"Por cobrar (saldo de clientes)";"2000000,00"`)), "CSV plata: totales al final");

console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTodo ok");
process.exit(fallas ? 1 : 0);
