// Tests puros (sin red ni base) de lib/consulta.ts: ruteo por palabras clave, meses/días, validación de la
// elección de la IA y plantillas de respuesta.
// Uso: npx tsx scripts/test-consulta.mts
import {
  armarRespuesta, buscarNombre, diasDelTexto, eleccionDesdeIA, mesDelTexto, NOMBRES_HERRAMIENTAS, promptConsulta,
  rutearPorPalabras, SUGERENCIAS, type Datos,
} from "../lib/consulta";
import { normalizarTexto } from "../lib/tarifas-calculo";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};
const eq = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (${JSON.stringify(a)})`);

// 5/12/2026 15:00 en Argentina.
const AHORA = new Date("2026-12-05T18:00:00Z");
const CAT = {
  choferes: ["Pedro Torres", "Luis Gómez", "Marcos Díaz"],
  clientes: ["FC LOGISTICA SA", "AGROPAMPA SRL", "CEREALERA DEL LITORAL SA", "PEREZ JUAN CARLOS"],
};
const rut = (t: string) => rutearPorPalabras(t, CAT, AHORA);

// ── Meses y días
const n = normalizarTexto;
eq(mesDelTexto(n("¿cuánto facturé este mes?"), AHORA), "2026-12", "este mes");
eq(mesDelTexto(n("el mes pasado"), AHORA), "2026-11", "mes pasado");
eq(mesDelTexto(n("en noviembre"), AHORA), "2026-11", "noviembre (ya pasó este año)");
eq(mesDelTexto(n("en diciembre"), AHORA), "2026-12", "diciembre (mes actual)");
eq(mesDelTexto(n("noviembre 2025"), AHORA), "2025-11", "mes con año");
eq(mesDelTexto(n("noviembre de 2025"), AHORA), "2025-11", "mes 'de' año");
eq(mesDelTexto(n("setiembre"), AHORA), "2026-09", "setiembre");
eq(mesDelTexto(n("en enero"), new Date("2026-03-10T15:00:00Z")), "2026-01", "enero visto desde marzo");
eq(mesDelTexto(n("en octubre"), new Date("2026-03-10T15:00:00Z")), "2025-10", "octubre visto desde marzo → año anterior");
eq(mesDelTexto(n("el 1 de enero a las 0 hs"), new Date("2027-01-01T01:00:00Z")), "2026-01", "UTC 1/1 01:00 todavía es diciembre en AR");
eq(mesDelTexto(n("quien me debe"), AHORA), null, "sin mes");
eq(diasDelTexto(n("qué vence esta semana")), 7, "esta semana → 7");
eq(diasDelTexto(n("qué vence la semana que viene")), 14, "semana que viene → 14");
eq(diasDelTexto(n("qué vence hoy")), 0, "hoy → 0");
eq(diasDelTexto(n("qué está vencido")), 0, "vencido → 0");
eq(diasDelTexto(n("vence en 10 días")), 10, "10 días");
eq(diasDelTexto(n("en 900 dias")), 365, "tope 365");
eq(diasDelTexto(n("vence este mes")), 30, "este mes → 30");
eq(diasDelTexto(n("qué vence")), null, "sin ventana");

// ── Nombres
eq(buscarNombre(n("viajes de torres"), CAT.choferes, "chofer"), "Pedro Torres", "chofer por apellido");
eq(buscarNombre(n("viajes de gomez"), CAT.choferes, "chofer"), "Luis Gómez", "chofer sin acento");
eq(buscarNombre(n("viajes de luis"), CAT.choferes, "chofer"), "Luis Gómez", "chofer por nombre");
eq(buscarNombre(n("viajes de pedrito"), CAT.choferes, "chofer"), null, "chofer que no está");
eq(buscarNombre(n("cuanto me debe fc"), CAT.clientes, "cliente"), "FC LOGISTICA SA", "cliente por abreviatura");
eq(buscarNombre(n("cuanto me debe cerealera del litoral"), CAT.clientes, "cliente"), "CEREALERA DEL LITORAL SA", "cliente por nombre");
eq(buscarNombre(n("cuanto me debe la sa"), CAT.clientes, "cliente"), null, "relleno (sa, la) no matchea");

// ── Ruteo por palabras clave
const casos: [string, Partial<ReturnType<typeof rut> & object>][] = [
  ["¿Cuánto facturé este mes?", { herramienta: "facturado", mes: "2026-12" }],
  ["cuanto facture en noviembre", { herramienta: "facturado", mes: "2026-11" }],
  ["¿Cuánto vendimos el mes pasado?", { herramienta: "facturado", mes: "2026-11" }],
  ["¿Quién me debe?", { herramienta: "deudores", cliente: null }],
  ["¿Cuánto me debe Fc?", { herramienta: "deudores", cliente: "FC LOGISTICA SA" }],
  ["¿Qué tengo por cobrar?", { herramienta: "deudores" }],
  ["¿Qué vence esta semana?", { herramienta: "vencimientos", dias: 7 }],
  ["¿Qué papeles están vencidos?", { herramienta: "vencimientos", dias: 0 }],
  ["¿Cuándo vence la VTV?", { herramienta: "vencimientos", dias: null }],
  ["¿Cuántos viajes hizo Torres en noviembre?", { herramienta: "viajes", chofer: "Pedro Torres", mes: "2026-11" }],
  ["¿Cuántos viajes hicimos para Agropampa este mes?", { herramienta: "viajes", cliente: "AGROPAMPA SRL", mes: "2026-12" }],
  ["¿Cuántos fletes hubo el mes pasado?", { herramienta: "viajes", mes: "2026-11", chofer: null }],
  ["¿Y Díaz?", { herramienta: "viajes", chofer: "Marcos Díaz" }],
  ["¿Qué falta facturar?", { herramienta: "por_facturar", mes: null }],
  ["viajes sin facturar", { herramienta: "por_facturar" }],
  ["¿Cuánto cobré este mes?", { herramienta: "cobrado", mes: "2026-12" }],
  ["¿Qué cheques entraron en octubre?", { herramienta: "cobrado", mes: "2026-10" }],
  ["¿Cuánto gasté en combustible?", { herramienta: "gastos", mes: null }],
  ["¿Cuánto gané este mes?", { herramienta: "ganancia", mes: "2026-12" }],
  ["margen de noviembre", { herramienta: "ganancia", mes: "2026-11" }],
  ["¿Cómo están los seguros?", { herramienta: "seguros" }],
  ["¿Quién no tiene AP?", { herramienta: "seguros" }],
  ["¿Qué pólizas están vencidas?", { herramienta: "seguros" }],
  ["¿Qué viajes hay en curso?", { herramienta: "en_curso" }],
  ["¿Quién está en la calle ahora?", { herramienta: "en_curso" }],
];
for (const [texto, esperado] of casos) {
  const r = rut(texto);
  const sub = r ? Object.fromEntries(Object.keys(esperado).map((k) => [k, r[k as keyof typeof r]])) : null;
  eq(sub, esperado, `ruteo «${texto}»`);
}
eq(rut("hola, ¿todo bien?"), null, "pregunta sin herramienta → null");
eq(rut(""), null, "vacío → null");
const lim = rut("¿Cuánto facturé este mes a Fc en 10 días?");
ok(lim && lim.cliente === null && lim.dias === null && lim.chofer === null, "facturado descarta params que no usa");
for (const s of SUGERENCIAS) ok(rut(s) !== null, `la sugerencia «${s}» tiene herramienta`);

// ── Elección de la IA (lista cerrada)
eq(eleccionDesdeIA({ herramienta: "facturado", mes: "2026-11" }, CAT), { herramienta: "facturado", mes: "2026-11", dias: null, chofer: null, cliente: null }, "IA válida");
eq(eleccionDesdeIA({ herramienta: "borrar_todo" }, CAT), null, "IA: herramienta fuera de la lista → null");
eq(eleccionDesdeIA({ herramienta: "deleteMany" }, CAT), null, "IA: herramienta inventada → null");
eq(eleccionDesdeIA(null, CAT), null, "IA: sin JSON → null");
eq(eleccionDesdeIA({ herramienta: "facturado", mes: "noviembre" }, CAT)?.mes, null, "IA: mes mal formado → null (mes actual)");
eq(eleccionDesdeIA({ herramienta: "viajes", chofer: "torres" }, CAT)?.chofer, "Pedro Torres", "IA: chofer se resuelve contra el catálogo");
eq(eleccionDesdeIA({ herramienta: "viajes", chofer: "Juan Inventado" }, CAT)?.chofer, null, "IA: chofer que no existe se descarta");
eq(eleccionDesdeIA({ herramienta: "deudores", cliente: "FC LOGISTICA SA" }, CAT)?.cliente, "FC LOGISTICA SA", "IA: cliente exacto");
eq(eleccionDesdeIA({ herramienta: "vencimientos", dias: "7" }, CAT)?.dias, 7, "IA: días como texto");
eq(eleccionDesdeIA({ herramienta: "vencimientos", dias: -3 }, CAT)?.dias, null, "IA: días negativos → default");
eq(eleccionDesdeIA({ herramienta: "vencimientos", dias: 5000 }, CAT)?.dias, 365, "IA: días con tope");
eq(eleccionDesdeIA({ herramienta: "seguros", chofer: "Pedro Torres", mes: "2026-11" }, CAT), { herramienta: "seguros", mes: null, dias: null, chofer: null, cliente: null }, "IA: params que no usa la herramienta se limpian");
const prompt = promptConsulta("¿quién me debe?", CAT, AHORA);
ok(NOMBRES_HERRAMIENTAS.every((h) => prompt.includes(h)) && prompt.includes("Pedro Torres") && prompt.includes("2026-12"), "prompt lista herramientas, catálogo y mes actual");

// ── Plantillas
const NOV = { y: 2026, m: 11, clave: "2026-11" };
const resp = (d: Datos) => armarRespuesta(d);

let r = resp({ herramienta: "facturado", mes: NOV, neto: 4628099.17, total: 5600000, cantidad: 4 });
eq(r.texto, "En noviembre 2026 facturaste $5.600.000 con IVA ($4.628.099 neto) en 4 comprobantes.", "facturado texto");
eq(r.href, "/admin/reportes?mes=2026-11", "facturado link al reporte del mes");
r = resp({ herramienta: "facturado", mes: NOV, neto: 0, total: 0, cantidad: 0 });
eq([r.texto, r.lineas.length], ["En noviembre 2026 no hay facturas emitidas cargadas.", 0], "facturado vacío");
r = resp({ herramienta: "facturado", mes: NOV, neto: 100, total: 121, cantidad: 1 });
ok(r.texto.includes("1 comprobante."), "facturado singular");

r = resp({ herramienta: "cobrado", mes: NOV, total: 1500000, cantidad: 2 });
eq([r.texto, r.href], ["En noviembre 2026 cobraste $1.500.000 en 2 pagos.", "/admin/pagos"], "cobrado");

r = resp({ herramienta: "gastos", mes: NOV, total: 350000, porCategoria: [{ tipo: "COMBUSTIBLE", monto: 300000, cantidad: 3 }, { tipo: "PEAJE", monto: 50000, cantidad: 5 }] });
eq(r.texto, "En noviembre 2026 gastaste $350.000.", "gastos texto");
eq(r.lineas, [{ label: "Combustible", valor: "$300.000" }, { label: "Peaje", valor: "$50.000" }], "gastos por categoría con etiqueta");

r = resp({ herramienta: "ganancia", mes: NOV, facturadoNeto: 1000000, egresos: 600000, margen: 400000, margenPct: 40 });
eq(r.texto, "En noviembre 2026 el margen da $400.000 (40% de lo facturado): facturaste $1.000.000 neto y gastaste $600.000.", "ganancia");

const filas = [
  { clienteId: "c1", cliente: "FC LOGISTICA SA", saldo: 3388000, mas30: 1694000 },
  { clienteId: "c2", cliente: "AGROPAMPA SRL", saldo: 500000, mas30: 0 },
  { clienteId: "c3", cliente: "PEREZ JUAN CARLOS", saldo: 0, mas30: 0 },
];
r = resp({ herramienta: "deudores", cliente: null, total: 3888000, vencidoMas30: 1694000, filas });
eq(r.texto, "Te deben $3.888.000 entre 2 clientes; $1.694.000 tienen más de 30 días. El que más debe es FC LOGISTICA SA ($3.388.000).", "deudores texto");
eq(r.lineas.length, 2, "deudores: solo los que deben");
eq(r.lineas[0].href, "/admin/cuenta-corriente/c1", "deudores: link a la cuenta del cliente");
r = resp({ herramienta: "deudores", cliente: null, total: 0, vencidoMas30: 0, filas: [] });
eq(r.texto, "Nadie te debe: está todo cobrado.", "deudores vacío");
r = resp({ herramienta: "deudores", cliente: "FC LOGISTICA SA", total: 3388000, vencidoMas30: 1694000, filas: [filas[0]] });
eq([r.texto, r.href], ["FC LOGISTICA SA te debe $3.388.000, de los cuales $1.694.000 tienen más de 30 días.", "/admin/cuenta-corriente/c1"], "deuda de un cliente");
r = resp({ herramienta: "deudores", cliente: "PEREZ JUAN CARLOS", total: 0, vencidoMas30: 0, filas: [] });
eq([r.texto, r.href], ["PEREZ JUAN CARLOS no te debe nada.", "/admin/cuenta-corriente"], "cliente sin deuda");

r = resp({ herramienta: "por_facturar", viajes: 5, monto: 5600000, sinPrecio: 1, porCliente: [{ cliente: "FC LOGISTICA SA", viajes: 3, monto: 4200000 }, { cliente: "AGROPAMPA SRL", viajes: 2, monto: 1400000 }] });
eq(r.texto, "Faltan facturar 5 viajes por $5.600.000 (1 viaje sin precio).", "por facturar texto");
eq(r.lineas[0], { label: "FC LOGISTICA SA · 3 viajes", valor: "$4.200.000" }, "por facturar por cliente");
eq(r.href, "/admin/facturar", "por facturar link");
r = resp({ herramienta: "por_facturar", viajes: 0, monto: 0, sinPrecio: 0, porCliente: [] });
eq(r.texto, "No falta facturar nada: todos los viajes terminados tienen factura.", "por facturar vacío");

r = resp({
  herramienta: "vencimientos",
  dias: 7,
  items: [
    { quien: "AD456FG", que: "VTV", dias: -10, href: "/admin/vehiculos/AD456FG" },
    { quien: "Gómez, Luis", que: "Psicoaptitud", dias: -2, href: null },
    { quien: "MKP987", que: "Seguro", dias: 5, href: null },
  ],
});
eq(r.texto, "2 ya vencidos y 1 vence esta semana.", "vencimientos texto");
eq(r.lineas.map((l) => l.valor), ["vencido hace 10 días", "vencido hace 2 días", "vence en 5 días"], "vencimientos días");
eq(r.lineas[0].href, "/admin/vehiculos/AD456FG", "vencimientos link a la ficha");
ok(!("href" in r.lineas[1]), "vencimiento sin ficha no tiene link");
r = resp({ herramienta: "vencimientos", dias: 7, items: [{ quien: "MKP987", que: "Seguro", dias: 0, href: null }] });
eq([r.texto, r.lineas[0].valor], ["1 vence esta semana.", "vence hoy"], "vence hoy");
r = resp({ herramienta: "vencimientos", dias: 7, items: [{ quien: "AD456FG", que: "VTV", dias: -5, href: null }] });
eq(r.texto, "1 ya vencido; no vence nada más esta semana.", "solo vencidos");
r = resp({ herramienta: "vencimientos", dias: 0, items: [{ quien: "AD456FG", que: "VTV", dias: -5, href: null }] });
eq(r.texto, "1 ya vencido.", "solo vencidos (hoy)");
r = resp({ herramienta: "vencimientos", dias: 30, items: [] });
eq(r.texto, "No vence nada en los próximos 30 días y no hay papeles vencidos.", "vencimientos vacío");

r = resp({ herramienta: "seguros", vencidos: 2, porVencer: 1, sinDatos: 0, choferesSinAP: 1, detalle: [{ quien: "AD456FG", que: "2 cuotas impagas" }] });
eq(r.texto, "Hay 2 vehículos con el seguro vencido o impago, 1 póliza por vencer, 1 chofer sin accidentes personales vigente.", "seguros texto");
eq(resp({ herramienta: "seguros", vencidos: 0, porVencer: 0, sinDatos: 0, choferesSinAP: 0, detalle: [] }).texto, "Los seguros están al día.", "seguros al día");

const porEstado = [
  { estado: "PENDIENTE", cantidad: 0 }, { estado: "EIR_RECIBIDO", cantidad: 3 }, { estado: "FACTURADO", cantidad: 1 },
];
r = resp({ herramienta: "viajes", mes: NOV, chofer: "Pedro Torres", cliente: null, total: 4, porEstado });
eq(r.texto, "En noviembre 2026 Pedro Torres hizo 4 viajes (sin contar presupuestos ni cancelados).", "viajes de un chofer");
eq(r.titulo, "Viajes de noviembre 2026 · Pedro Torres", "viajes título");
eq(r.lineas, [{ label: "EIR recibido", valor: "3" }, { label: "Facturado", valor: "1" }], "viajes por estado sin ceros");
r = resp({ herramienta: "viajes", mes: NOV, chofer: null, cliente: "FC LOGISTICA SA", total: 1, porEstado });
eq(r.texto, "En noviembre 2026 hubo 1 viaje para FC LOGISTICA SA (sin contar presupuestos ni cancelados).", "viajes de un cliente");

r = resp({ herramienta: "en_curso", total: 2, porEstado: [{ estado: "EN_CURSO", cantidad: 1 }, { estado: "PENDIENTE", cantidad: 1 }] });
eq([r.texto, r.href], ["Hay 2 viajes sin terminar.", "/admin/operaciones"], "en curso");

for (const h of NOMBRES_HERRAMIENTAS) ok(casos.some(([, e]) => e.herramienta === h), `hay caso de ruteo para ${h}`);

console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTodo ok");
process.exit(fallas ? 1 : 0);
