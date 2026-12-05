// Tests puros (sin red ni base) de /admin/facturar: provincia de origen, IVA, agrupado por cliente, pedido,
// planilla, nombre de archivo de ARCA, lectura de la IA y validación del borrador.
// Uso: npx tsx scripts/test-facturar.mts
import {
  agruparPorCliente, conflictoFacturar, csvPlanilla, cuitConGuiones, estadoViajesFacturados, filaFacturar, provinciaDe, sumar,
  textoPedido, totalPorFacturar, viajesMismoImporte, avisoMismoImporte, type ViajeFacturable,
} from "../lib/facturar-calculo";
import {
  armarBorrador, formatoNumero, formatoPuntoVenta, parsearLecturaFactura, parsearNombreArchivoArca, validarBorrador,
  type BorradorFactura,
} from "../lib/facturar-arca";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};
const eq = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (${JSON.stringify(a)})`);

// ── Provincia
eq(provinciaDe("Córdoba"), "Córdoba", "provincia exacta");
eq(provinciaDe("cordoba"), "Córdoba", "provincia sin acento");
eq(provinciaDe("Rosario"), "Santa Fe", "Rosario → Santa Fe");
eq(provinciaDe("Puerto Rosario (TPR)"), "Santa Fe", "TPR → Santa Fe");
eq(provinciaDe("Ciudad Autónoma de Buenos Aires"), "Ciudad Autónoma de Buenos Aires", "CABA exacta (no Buenos Aires)");
eq(provinciaDe("Buenos Aires"), "Buenos Aires", "Buenos Aires");
eq(provinciaDe("Zárate"), "Buenos Aires", "Zárate → Buenos Aires");
eq(provinciaDe("Villa María, Córdoba"), "Córdoba", "ciudad + provincia");
eq(provinciaDe("Paraná"), "Entre Ríos", "Paraná → Entre Ríos");
eq(provinciaDe("Lugar raro"), "Lugar raro", "desconocido queda como está");
eq(provinciaDe(""), "", "vacío");

// ── IVA por viaje (respeta precioConIva)
const base: ViajeFacturable = {
  id: "v1aaaaaaaaaa", numero: 12, estado: "EIR_RECIBIDO", fecha: "2026-11-20T00:00:00.000Z", origen: "Rosario", destino: "Córdoba",
  contenedor: null, precio: 1_400_000, precioConIva: false, clienteId: "c1", clienteNombre: "ACME SA",
  cuit: "30718188403", condicionIva: "RI",
};
const sinIva = filaFacturar(base);
eq([sinIva.neto, sinIva.iva, sinIva.total], [1_400_000, 294_000, 1_694_000], "precio sin IVA: suma 21%");
const conIva = filaFacturar({ ...base, precio: 1_210_000, precioConIva: true });
eq([conIva.neto, conIva.iva, conIva.total], [1_000_000, 210_000, 1_210_000], "precio con IVA: se desglosa");
const sinPrecio = filaFacturar({ ...base, precio: null });
ok(sinPrecio.sinPrecio && sinPrecio.total === 0, "sin precio: marcado y en cero");
eq(sinIva.provinciaOrigen, "Santa Fe", "fila trae provincia de origen");

// ── Agrupado
const viajes: ViajeFacturable[] = [
  { ...base, id: "v2", numero: 13, fecha: "2026-11-22T00:00:00.000Z", origen: "Santa Fe" },
  base,
  { ...base, id: "v3", clienteId: "c9", cuit: "30718188403", clienteNombre: "ACME SA (otra ficha)", precio: 100, precioConIva: true },
  { ...base, id: "v4", clienteId: null, cuit: null, clienteNombre: "Juan Pérez", condicionIva: null, precio: 50_000 },
  { ...base, id: "v5", clienteId: null, cuit: null, clienteNombre: "juan perez", condicionIva: null, precio: 50_000 },
];
const g = agruparPorCliente(viajes);
eq(g.length, 2, "agrupa por CUIT (dos fichas, mismo CUIT = un grupo) y por nombre");
eq(g[0].cuit, "30718188403", "el de mayor total primero");
eq(g[0].viajes.map((v) => v.id), ["v1aaaaaaaaaa", "v3", "v2"], "viajes ordenados por fecha (estable en empate)");
eq(g[0].tipoSugerido, "FAC A", "RI con CUIT → Factura A");
eq(g[1].tipoSugerido, "FAC B", "sin condición → Factura B");
eq(g[1].viajes.length, 2, "mismo nombre normalizado = mismo grupo");
eq(g[0].total, sumar(g[0].viajes).total, "total del grupo = suma de viajes");
eq(g[1].total, 121_000, "total sin IVA ×2 con IVA");

// ── Pedido y planilla
const dos = g[0].viajes.filter((v) => v.id !== "v3");
const txt = textoPedido(g[0], dos);
ok(txt.includes("CUIT: 30-71818840-3"), "pedido con CUIT con guiones");
ok(txt.includes("Origen: Santa Fe → Córdoba"), "pedido con provincia de origen");
ok(txt.includes("Factura A"), "pedido dice el tipo");
ok(txt.includes("20/11/2026"), "pedido con fecha dd/mm/aaaa");
ok(txt.includes("1) Viaje V-0012 · 20/11/2026") && txt.includes("2) Viaje V-0013"), "pedido con número de viaje");
ok(txt.includes("no están repetidos"), "pedido aclara que mismo importe no es duplicado");
ok(!textoPedido(g[0], dos.slice(0, 1)).includes("repetidos"), "un solo viaje: sin aclaración");
ok(/Total: neto \$ 2\.800\.000,00 \+ IVA \$ 588\.000,00 = \$ 3\.388\.000,00/.test(txt), "pedido con total");
const csv = csvPlanilla(g[0], dos);
const lineas = csv.replace(/^\uFEFF/, "").trim().split("\r\n");
eq(lineas[0], '"Fecha";"Viaje";"Cliente";"CUIT";"Origen (provincia)";"Destino";"Neto";"IVA";"Total"', "encabezado de planilla");
eq(lineas[1], '"20/11/2026";"V-0012";"ACME SA";"30-71818840-3";"Santa Fe";"Córdoba";"1400000,00";"294000,00";"1694000,00"', "fila de planilla");
ok(lineas[3].includes('"TOTAL"') && lineas[3].endsWith('"3388000,00"'), "fila de total");
eq(cuitConGuiones("2012345678"), "2012345678", "CUIT incompleto queda igual");

// ── Mismo importe ≠ duplicado
eq(viajesMismoImporte([{ total: 10, sinPrecio: false }, { total: 10, sinPrecio: false }, { total: 5, sinPrecio: false }]), 2, "dos con el mismo importe");
eq(viajesMismoImporte([{ total: 0, sinPrecio: true }, { total: 0, sinPrecio: true }]), 0, "sin precio no cuenta");
ok(/no son duplicados/.test(avisoMismoImporte(3) ?? ""), "aviso dice que NO son duplicados");
eq(avisoMismoImporte(0), null, "sin repetidos → sin aviso");

// ── Nombre de archivo ARCA
eq(parsearNombreArchivoArca("30718188403_001_00001_00000169.pdf"),
  { cuitEmisor: "30718188403", tipoCod: 1, tipo: "FAC A", puntoVenta: "0001", numero: "00000169" }, "nombre ARCA factura A");
eq(parsearNombreArchivoArca("30718188403_006_00002_00001234 (1).pdf")?.tipo, "FAC B", "tolera sufijo del navegador");
eq(parsearNombreArchivoArca("C:\\Users\\x\\30718188403_003_00001_00000007.pdf")?.tipo, "NDC A", "tolera ruta; nota de crédito");
eq(parsearNombreArchivoArca("factura.pdf"), null, "nombre común → null");
eq(parsearNombreArchivoArca("30718188403_001_00000_00000169.pdf"), null, "PV 0 → null");
eq(parsearNombreArchivoArca("3071818840_001_00001_00000169.pdf"), null, "CUIT corto → null");
eq([formatoPuntoVenta("00001"), formatoNumero(169)], ["0001", "00000169"], "formato PV/número como la emisión ARCA");

// ── Lectura de la IA
const l = parsearLecturaFactura('```json\n{"codigoTipo": "001", "letra": "A", "puntoVenta": "00001", "numero": "169", "fecha": "2026-12-01", "cuitEmisor": "30-71818840-3", "cuitReceptor": "30-50000000-1", "razonSocialReceptor": "ACME SA", "neto": "1.400.000,00", "iva": 294000, "total": "1694000.00", "cae": "123"}\n```');
eq(l, {
  tipo: "FAC A", puntoVenta: "0001", numero: "00000169", fecha: "2026-12-01", cuit: "30500000001", cuitEmisor: "30718188403",
  razonSocial: "ACME SA", montoNeto: 1_400_000, iva: 294_000, total: 1_694_000, descripcion: null,
}, "lectura IA normalizada");
eq(parsearLecturaFactura('{"descripcion": "  Flete a Lincoln  "}')?.descripcion, "Flete a Lincoln", "lee la descripción");
eq(parsearLecturaFactura('{"letra":"B","fecha":"31/02/2026","total":-5}')?.tipo, "FAC B", "letra sin código");
eq(parsearLecturaFactura('{"fecha":"31/02/2026"}')?.fecha, null, "fecha imposible → null");
eq(parsearLecturaFactura('{"total":-5}')?.total, null, "total negativo → null");
eq(parsearLecturaFactura("no pude leer"), null, "sin JSON → null");

// ── Borrador: esperado + IA + nombre de archivo
const esperado: BorradorFactura = {
  tipo: "FAC A", puntoVenta: "", numero: "", fecha: "2026-12-05", cuit: "30718188403", razonSocial: "ACME SA",
  montoNeto: 1_400_000, iva: 294_000, total: 1_694_000,
};
const b1 = armarBorrador(esperado, { numero: "00000999", total: 1_700_000, razonSocial: null }, parsearNombreArchivoArca("30718188403_006_00003_00000170.pdf"));
eq([b1.tipo, b1.puntoVenta, b1.numero], ["FAC B", "0003", "00000170"], "el nombre de archivo manda en tipo/PV/número");
eq([b1.total, b1.razonSocial], [1_700_000, "ACME SA"], "IA pisa lo esperado salvo nulls");
eq(armarBorrador(esperado, null, null), esperado, "sin lectura queda lo esperado");

// ── Validación
const v1 = validarBorrador({ ...esperado, puntoVenta: "1", numero: "169", montoNeto: "1.400.000,00" });
ok("datos" in v1 && v1.datos.puntoVenta === "0001" && v1.datos.numero === "00000169" && v1.datos.montoNeto === 1_400_000, "valida y normaliza");
ok("error" in validarBorrador({ ...esperado, puntoVenta: "1", numero: "" }), "sin número → error");
ok("error" in validarBorrador({ ...esperado, puntoVenta: "1", numero: "1", cuit: "" }), "factura A sin CUIT → error");
ok("datos" in validarBorrador({ ...esperado, tipo: "FAC B", puntoVenta: "1", numero: "1", cuit: "" }), "factura B sin CUIT ok");
ok("error" in validarBorrador({ ...esperado, tipo: "REC X", puntoVenta: "1", numero: "1" }), "tipo desconocido → error");
ok("error" in validarBorrador({ ...esperado, puntoVenta: "1", numero: "1", total: 0 }), "total cero → error");
ok("error" in validarBorrador({ ...esperado, puntoVenta: "1", numero: "1", fecha: "2026-02-30" }), "fecha inválida → error");
ok("error" in validarBorrador(null), "null → error");

// ── Solo facturas y notas de débito (sin notas de crédito)
const base1 = { ...esperado, puntoVenta: "1", numero: "1" };
for (const t of ["FAC A", "FCE A", "NDB A"]) ok("datos" in validarBorrador({ ...base1, tipo: t }), `${t} se acepta`);
for (const t of ["NDC A", "NDC B", "ndc b"]) {
  const r = validarBorrador({ ...base1, tipo: t });
  ok("error" in r && /notas de crédito/.test(r.error), `${t} → error claro de nota de crédito`);
}

// ── Importes vacíos no son cero
for (const k of ["montoNeto", "iva", "total"] as const) {
  const r = validarBorrador({ ...base1, [k]: "" });
  eq("error" in r ? r.error : null, "Revisá los importes", `${k} vacío → Revisá los importes`);
  const r2 = validarBorrador({ ...base1, [k]: "   " });
  eq("error" in r2 ? r2.error : null, "Revisá los importes", `${k} en blanco → Revisá los importes`);
}
const ivaCero = validarBorrador({ ...base1, tipo: "FAC C", iva: "0" });
ok("datos" in ivaCero && ivaCero.datos.iva === 0, "IVA \"0\" escrito sí vale (factura C)");
eq(parsearLecturaFactura('{"neto":"","iva":" ","total":"1.000,50"}'), {
  tipo: null, puntoVenta: null, numero: null, fecha: null, cuit: null, cuitEmisor: null, razonSocial: null,
  montoNeto: null, iva: null, total: 1000.5, descripcion: null,
}, "IA: importes vacíos → null (no 0)");

// ── Revalidación del servidor al guardar
const va = { id: "v1", facturasEmitidas: [] as string[], cuitCliente: "30718188403" };
eq(conflictoFacturar([va], null, "30718188403"), null, "sin facturas y CUIT igual → ok");
eq(conflictoFacturar([{ ...va, facturasEmitidas: ["f1"] }], "f1", "30718188403"), null, "la única factura es la previa → ok");
ok(conflictoFacturar([va, { ...va, id: "v2", facturasEmitidas: ["f2"] }], "f1", "30718188403") !== null, "otro viaje con otra factura → 409");
ok(conflictoFacturar([{ ...va, facturasEmitidas: ["f2"] }], null, "30718188403") !== null, "factura nueva y el viaje ya tiene una → 409");
ok(/CUIT/.test(conflictoFacturar([va], null, "20111111112") ?? ""), "CUIT distinto al del cliente → 409");
eq(conflictoFacturar([{ ...va, cuitCliente: null }], null, "20111111112"), null, "viaje sin CUIT conocido → no se compara");
eq(conflictoFacturar([va], null, ""), null, "factura sin CUIT (B a consumidor) → no se compara");
eq(conflictoFacturar([{ ...va, cuitCliente: "30-71818840-3" }], null, "30718188403"), null, "CUIT con guiones se normaliza");
eq(estadoViajesFacturados("cobrada"), "COBRADO", "factura previa cobrada → viajes COBRADO");
eq(estadoViajesFacturados("pendiente"), "FACTURADO", "factura pendiente → FACTURADO");
eq(estadoViajesFacturados(undefined), "FACTURADO", "factura nueva → FACTURADO");

// ── Total "Por facturar" del inicio = suma de filaFacturar() (con IVA, respeta precioConIva y sin precio)
const varios: ViajeFacturable[] = [
  base, { ...base, id: "v2", precio: 1_210_000, precioConIva: true }, { ...base, id: "v3", precio: null }, { ...base, id: "v4", precio: 333.33 },
];
eq(totalPorFacturar(varios), sumar(varios.map(filaFacturar)).total, "total del inicio = total de /admin/facturar");
eq(totalPorFacturar(varios.slice(0, 3)), 1_694_000 + 1_210_000, "con IVA, no el precio crudo");
eq(totalPorFacturar([]), 0, "sin viajes → 0");

console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTodo ok");
process.exit(fallas ? 1 : 0);
