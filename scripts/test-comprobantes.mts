// Tests puros (sin red ni base): CSV/ZIP de "Mis Comprobantes", FECompConsultar, conciliación y cuenta corriente.
// Uso: npx tsx scripts/test-comprobantes.mts
import { deflateRawSync } from "zlib";
import {
  extraerCsvDeZip, numeroAR, parsearMisComprobantes, proponerConciliacion, textoDesdeArchivo, tipoDesdeTexto,
} from "../lib/comprobantes-arca";
import { armarFECompConsultar, parsearFECompConsultar } from "../lib/arca/wsfe";
import { antiguedad, calcularCuenta } from "../lib/cuenta-corriente-calculo";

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

// ── Números y tipos
ok(numeroAR("1.234.567,89") === 1234567.89, "número AR con miles");
ok(numeroAR("1234,5") === 1234.5, "número coma decimal");
ok(numeroAR("1234.56") === 1234.56, "número punto decimal");
ok(numeroAR("") === 0, "vacío = 0");
ok(numeroAR("abc") === null, "texto inválido");
ok(tipoDesdeTexto("1 - Factura A")?.label === "FAC A", "tipo '1 - Factura A'");
ok(tipoDesdeTexto("011")?.label === "FAC C", "tipo '011'");
ok(tipoDesdeTexto("Nota de Crédito B")?.label === "NDC B", "tipo texto NC B");

// ── Variante nueva (sin título), encabezados largos, UTF-8 con BOM
const nuevo =
  "﻿Fecha de Emisión;Tipo de Comprobante;Punto de Venta;Número Desde;Número Hasta;Cód. Autorización;Tipo Doc. Emisor;Nro. Doc. Emisor;Denominación Emisor;Tipo Cambio;Moneda;Imp. Neto Gravado Total;Imp. Neto No Gravado;Imp. Op. Exentas;Otros Tributos;Total IVA;Imp. Total\r\n" +
  '2026-11-03;1;00005;00001234;00001234;76123456789012;80;30500010912;"YPF S.A.";1,00;$;100.000,00;0,00;0,00;1.500,00;21.000,00;122.500,00\r\n' +
  "2026-11-10;6;2;99;99;;80;20-12345678-6;GOMERIA EL TANO;1;$;5000;0;0;0;1050;6050\r\n" +
  "2026-11-11;1;2;100;100;;80;123;MAL CUIT;1;$;1;0;0;0;0;1\r\n";
const a = parsearMisComprobantes(nuevo);
ok(a.movimiento === "recibida", "detecta recibidas");
ok(a.filas.length === 2 && a.errores.length === 1, `2 filas válidas y 1 error (${a.filas.length}/${a.errores.length})`);
const f0 = a.filas[0];
ok(f0.tipo === "FAC A" && f0.puntoVenta === "0005" && f0.numero === "00001234", "tipo/PV/número normalizados");
ok(f0.cuit === "30500010912" && f0.razonSocial === "YPF S.A.", "CUIT y denominación (con comillas)");
ok(f0.montoNeto === 100000 && f0.iva === 21000 && f0.otrosTributos === 1500 && f0.total === 122500, "importes");
ok(f0.fecha.toISOString() === "2026-11-03T00:00:00.000Z" && f0.cae === "76123456789012", "fecha y CAE");
ok(a.filas[1].cuit === "20123456786" && a.filas[1].tipo === "FAC B", "CUIT con guiones");

// ── Variante vieja: con título arriba, encabezados cortos, fecha dd/mm/aaaa, Windows-1252, USD
const viejo =
  "Mis Comprobantes Recibidos - CUIT 30718188403\n" +
  "Fecha;Tipo;Punto de Venta;Número Desde;Número Hasta;Cód. Autorización;Tipo Doc. Emisor;Nro. Doc. Emisor;Denominación Emisor;Tipo Cambio;Moneda;Imp. Neto Gravado;Imp. Neto No Gravado;Imp. Op. Exentas;IVA;Imp. Total\n" +
  "05/11/2026;1 - Factura A;3;45;45;7600;80;30711111119;TALLER MECÁNICO SRL;1;$;10000,00;0;0;2100,00;12100,00\n" +
  "06/11/2026;11 - Factura C;3;46;46;7600;80;30711111119;TALLER MECÁNICO SRL;1000,5;DOL;100,00;0;0;0;100,00\n" +
  ";;;;;;;;;;;;;;;\n" +
  "Total;;;;;;;;;;;;;;;112100\n";
const latin1 = Buffer.from(viejo, "latin1");
const b = parsearMisComprobantes(textoDesdeArchivo(latin1));
ok(b.filas.length === 2, `variante con título: 2 filas (${b.filas.length}, errores: ${b.errores.join(" | ")})`);
ok(b.filas[0].razonSocial === "TALLER MECÁNICO SRL", "decodifica Windows-1252");
ok(b.filas[0].fecha.toISOString().startsWith("2026-11-05") && b.filas[0].total === 12100, "fecha dd/mm/aaaa e importe");
ok(b.filas[1].tipo === "FAC C" && b.filas[1].total === 100050, "moneda extranjera convertida a pesos");

// ── Emitidos se detectan como tales
const emit = "Fecha;Tipo;Punto de Venta;Número Desde;Nro. Doc. Receptor;Denominación Receptor;Imp. Total\n05/11/2026;1;1;1;30500010912;X;100\n";
ok(parsearMisComprobantes(emit).movimiento === "emitida", "detecta emitidos");
lanza(() => parsearMisComprobantes("hola;chau\n1;2\n"), /Formato no reconocido/, "rechaza CSV ajeno");

// ── ZIP (deflate y store), con zip-bomb y sin csv
function zip(nombre: string, datos: Buffer, metodo: 0 | 8, declarado?: number): Buffer {
  const comp = metodo === 8 ? deflateRawSync(datos) : datos;
  const n = Buffer.from(nombre);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(metodo, 8);
  local.writeUInt32LE(comp.length, 18);
  local.writeUInt32LE(datos.length, 22);
  local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(metodo, 10);
  central.writeUInt32LE(comp.length, 20);
  central.writeUInt32LE(declarado ?? datos.length, 24);
  central.writeUInt16LE(n.length, 28);
  central.writeUInt32LE(0, 42);
  const cdOff = local.length + n.length + comp.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + n.length, 12);
  eocd.writeUInt32LE(cdOff, 16);
  return Buffer.concat([local, n, comp, central, n, eocd]);
}
const csvBuf = Buffer.from(nuevo, "utf8");
ok(parsearMisComprobantes(textoDesdeArchivo(zip("comprobantes.csv", csvBuf, 8))).filas.length === 2, "ZIP deflate");
ok(extraerCsvDeZip(zip("x/Comprobantes.CSV", csvBuf, 0)).equals(csvBuf), "ZIP store");
lanza(() => extraerCsvDeZip(zip("a.txt", csvBuf, 8)), /no contiene/, "ZIP sin csv");
lanza(() => extraerCsvDeZip(zip("a.csv", Buffer.alloc(200_000), 8), 100_000), /demasiado grande/, "ZIP bomba (tamaño declarado)");
lanza(() => extraerCsvDeZip(zip("a.csv", Buffer.alloc(200_000), 8, 10), 100_000), /descomprimir/, "ZIP bomba (tamaño mentido)");
lanza(() => textoDesdeArchivo(Buffer.from([0x25, 0x50, 0x44, 0x46, 0, 1, 2])), /no es un CSV/, "rechaza binario");

// ── FECompConsultar
const ta = { token: "t<k>", sign: "s&g", expira: "" };
const req = armarFECompConsultar(ta, 3, 1, 15);
ok(req.includes("<ar:CbteNro>15</ar:CbteNro>") && req.includes("<ar:Token>t&lt;k&gt;</ar:Token>"), "armado FECompConsultar escapado");
const okXml = `<soap:Envelope><soap:Body><FECompConsultarResponse><FECompConsultarResult><ResultGet>
<Concepto>2</Concepto><DocTipo>80</DocTipo><DocNro>30500010912</DocNro><CbteDesde>15</CbteDesde><CbteHasta>15</CbteHasta>
<CbteFch>20261120</CbteFch><ImpTotal>121000</ImpTotal><ImpTotConc>0</ImpTotConc><ImpNeto>100000</ImpNeto><ImpOpEx>0</ImpOpEx>
<ImpTrib>0</ImpTrib><ImpIVA>21000</ImpIVA><MonId>PES</MonId><MonCotiz>1</MonCotiz><Resultado>A</Resultado>
<CodAutorizacion>76489123456789</CodAutorizacion><EmisionTipo>CAE</EmisionTipo><FchVto>20261130</FchVto><PtoVta>3</PtoVta><CbteTipo>1</CbteTipo>
</ResultGet></FECompConsultarResult></FECompConsultarResponse></soap:Body></soap:Envelope>`;
const c = parsearFECompConsultar(okXml).comprobante;
ok(c?.numero === 15 && c.cbteTipo === 1 && c.ptoVta === 3 && c.docNro === "30500010912", "parsea comprobante");
ok(c?.total === 121000 && c.neto === 100000 && c.iva === 21000 && c.cae === "76489123456789" && c.caeVto === "20261130", "importes y CAE");
const no = parsearFECompConsultar(`<FECompConsultarResult><Errors><Err><Code>602</Code><Msg>No existen datos en nuestros registros para los parametros ingresados.</Msg></Err></Errors></FECompConsultarResult>`);
ok(no.comprobante === null && no.inexistente, "602 = inexistente");
const err = parsearFECompConsultar(`<FECompConsultarResult><Errors><Err><Code>600</Code><Msg>ValidacionDeToken</Msg></Err></Errors></FECompConsultarResult>`);
ok(err.comprobante === null && !err.inexistente && err.errores[0]?.code === "600", "otros errores no son inexistente");

// ── Conciliación
const fac = { cuit: "30500010912", total: 122500, fecha: new Date("2026-11-03T00:00:00Z"), puntoVenta: "0005", numero: "00001234" };
const g = (id: string, monto: number, dias: number, extra: Partial<{ proveedorCuit: string; nroComprobante: string }> = {}) => ({
  id, monto, fecha: new Date(fac.fecha.getTime() + dias * 864e5), descripcion: id,
  proveedorCuit: extra.proveedorCuit ?? null, nroComprobante: extra.nroComprobante ?? null,
});
const props = proponerConciliacion(fac, [
  g("exacto", 122500, 0, { nroComprobante: "0005-00001234" }),
  g("cerca", 123500, 6),
  g("lejos-fecha", 122500, 8),
  g("lejos-monto", 125000, 0),
  g("otro-cuit", 122500, 0, { proveedorCuit: "20111111112" }),
]);
ok(props.map((p) => p.gastoId).join(",") === "exacto,cerca", `propone solo los que entran, mejor primero (${props.map((p) => p.gastoId)})`);

// ── Cuenta corriente
const hoy = new Date("2026-12-03T12:00:00Z");
ok(antiguedad(new Date("2026-11-20T00:00:00Z"), hoy) === "0-30" && antiguedad(new Date("2026-08-01T00:00:00Z"), hoy) === "+90", "tramos de antigüedad");
const cta = calcularCuenta(
  [
    { id: "f1", tipo: "FAC A", fecha: new Date("2026-08-01T00:00:00Z"), total: 1000, aplicaciones: [{ pagoId: "p1", monto: 400 }] },
    { id: "f2", tipo: "FAC A", fecha: new Date("2026-11-20T00:00:00Z"), total: 500, aplicaciones: [] },
    { id: "nc", tipo: "NDC A", fecha: new Date("2026-11-25T00:00:00Z"), total: 100, aplicaciones: [] },
  ],
  hoy
);
ok(cta.saldo === 1000, `saldo = facturas − NC − aplicados (${cta.saldo})`);
ok(cta.tramos["+90"] === 600 && cta.tramos["0-30"] === 400, `antigüedad por factura (${JSON.stringify(cta.tramos)})`);

if (fallas) {
  console.log(`${fallas} falla(s)`);
  process.exit(1);
}
console.log("todo ok");
