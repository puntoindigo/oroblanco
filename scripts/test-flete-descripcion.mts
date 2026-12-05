// Tests puros de lib/flete-descripcion.ts (regla del dueño: "Flete a X" = Rosario → X, "Flete desde X" = X → Rosario,
// "Flete local" = Rosario → Rosario) y de lib/viaje-numero.ts (número visible V-0012 y buscador).
// Uso: npx tsx scripts/test-flete-descripcion.mts
import { aplicarFlete, localidadConProvincia, parsearFlete, textoRuta } from "../lib/flete-descripcion";
import { coincideBusquedaViaje, formatNumeroViaje, parseNumeroViaje } from "../lib/viaje-numero";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};
const eq = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (${JSON.stringify(a)})`);

const ROS = { lugar: "Rosario", prov: "Santa Fe" };

// ── Flete a X
eq(parsearFlete("Flete a Córdoba"), { tipo: "a", origen: "Rosario", destino: "Córdoba", provinciaOrigen: "Santa Fe", provinciaDestino: "Córdoba" }, "flete a provincia");
eq(parsearFlete("FLETE A RIO SEGUNDO/CORDOBA"), { tipo: "a", origen: "Rosario", destino: "Río Segundo", provinciaOrigen: "Santa Fe", provinciaDestino: "Córdoba" }, "localidad/provincia en mayúsculas");
eq(parsearFlete("Flete a Río Segundo"), { tipo: "a", origen: "Rosario", destino: "Río Segundo", provinciaOrigen: "Santa Fe", provinciaDestino: "Córdoba" }, "Río Segundo → Córdoba");
eq(parsearFlete("Flete a Lincoln")?.provinciaDestino, "Buenos Aires", "Lincoln → Buenos Aires");
eq(parsearFlete("3 Fc de Flete a Córdoba 1.400.000 cada viaje")?.destino, "Córdoba", "frase de WhatsApp: corta el importe");
eq(parsearFlete("Flete a Lincoln x 3")?.destino, "Lincoln", "corta 'x 3'");
eq(parsearFlete("Flete a Lincoln $ 350.000")?.destino, "Lincoln", "corta el $");
eq(parsearFlete("Servicio de flete a Villa María, Córdoba - contenedor MSCU1234567")?.destino, "Villa María", "corta ' - contenedor'");
eq(parsearFlete("Fletes a Pergamino")?.provinciaDestino, "Buenos Aires", "plural");
eq(parsearFlete("flete hasta zarate")?.destino, "Zárate", "hasta + sin acento → nombre canónico");
eq(parsearFlete("Flete a CABA")?.provinciaDestino, "Ciudad Autónoma de Buenos Aires", "CABA");
eq(parsearFlete("Flete a Pueblo Desconocido"), { tipo: "a", origen: "Rosario", destino: "Pueblo Desconocido", provinciaOrigen: "Santa Fe", provinciaDestino: null }, "localidad desconocida: texto y provincia null");
eq(parsearFlete("Flete a Pueblo Desconocido, Córdoba")?.provinciaDestino, "Córdoba", "desconocida con provincia al lado");
eq(parsearFlete("Flete a Pilar")?.provinciaDestino, null, "ambigua (Pilar) → provincia null");

// ── Flete desde X
eq(parsearFlete("Flete desde Lincoln"), { tipo: "desde", origen: "Lincoln", destino: "Rosario", provinciaOrigen: "Buenos Aires", provinciaDestino: "Santa Fe" }, "desde: X → Rosario");
eq(parsearFlete("FLETE DESDE RIO SEGUNDO/CORDOBA")?.provinciaOrigen, "Córdoba", "desde con provincia");
eq(parsearFlete("Flete desde Pueblo Raro")?.provinciaOrigen, null, "desde desconocido: provincia null");

// ── Flete local
eq(parsearFlete("Flete local"), { tipo: "local", origen: ROS.lugar, destino: ROS.lugar, provinciaOrigen: ROS.prov, provinciaDestino: ROS.prov }, "local: Rosario → Rosario");
eq(parsearFlete("2 fletes locales de 350.000")?.tipo, "local", "fletes locales");

// ── No es flete
eq(parsearFlete("Servicio de transporte"), null, "sin 'flete' → null");
eq(parsearFlete("Flete"), null, "solo 'flete' → null");
eq(parsearFlete("Flete de Rosario a Córdoba"), null, "otra forma (no es a/desde/local) → null");
eq(parsearFlete(""), null, "vacío");
eq(parsearFlete(null), null, "null");

// ── Localidades sueltas
eq(localidadConProvincia("Rosario (TPR)"), { lugar: "Rosario", provincia: "Santa Fe" }, "Rosario (TPR)");
eq(localidadConProvincia("Lincoln, Bs As"), { lugar: "Lincoln", provincia: "Buenos Aires" }, "alias de provincia");
eq(localidadConProvincia("Puerto Rosario"), { lugar: "Puerto Rosario", provincia: "Santa Fe" }, "contiene una localidad conocida");
eq(localidadConProvincia("  "), { lugar: "", provincia: null }, "vacío");

eq(textoRuta(parsearFlete("Flete a Río Segundo")!), "Rosario (Santa Fe) → Río Segundo (Córdoba)", "texto de la sugerencia");
eq(textoRuta(parsearFlete("Flete a Córdoba")!), "Rosario (Santa Fe) → Córdoba", "no repite provincia = lugar");

eq(parsearFlete("flete a Córdoba desde Villa Constitución mañana")?.destino, "Córdoba", "corta en 'desde'");
eq(parsearFlete("Flete a Lincoln para Fc el lunes")?.destino, "Lincoln", "corta en 'para'");

// ── Alta rápida (borrador con provincia + localidad)
const vacio = { origen: null, origenLocalidad: null, destino: null, destinoLocalidad: null, avisos: [] as string[] };
eq(aplicarFlete(vacio, "Flete local para Fc 350.000"), { ...vacio, origen: "Santa Fe", origenLocalidad: "Rosario", destino: "Santa Fe", destinoLocalidad: "Rosario" }, "rápido: local completa Rosario → Rosario");
eq(aplicarFlete(vacio, "flete desde Lincoln"), { ...vacio, origen: "Buenos Aires", origenLocalidad: "Lincoln", destino: "Santa Fe", destinoLocalidad: "Rosario" }, "rápido: desde X → Rosario");
eq(aplicarFlete({ ...vacio, destinoLocalidad: "Río Segundo", avisos: ['No sé de qué provincia es "Río Segundo"'] }, "flete a Río Segundo"),
  { ...vacio, origen: "Santa Fe", origenLocalidad: "Rosario", destino: "Córdoba", destinoLocalidad: "Río Segundo" }, "rápido: a X reconocida, saca el aviso viejo");
eq(aplicarFlete({ ...vacio, origen: "Santa Fe", origenLocalidad: "Villa Constitución" }, "flete a Córdoba")?.origenLocalidad, "Villa Constitución", "rápido: no pisa un origen dicho");
eq(aplicarFlete(vacio, "flete a Pueblo Raro").avisos, ['No sé de qué provincia es "Pueblo Raro"'], "rápido: desconocida pide provincia");
eq(aplicarFlete(vacio, "3 viajes a Córdoba"), vacio, "rápido: sin 'flete' no cambia nada");

// ── Número de viaje
eq(formatNumeroViaje(12), "V-0012", "V-0012");
eq(formatNumeroViaje(12345), "V-12345", "más de 4 dígitos");
eq(formatNumeroViaje(null), "", "sin número");
eq(["V-12", "v12", "V 0012", "#12", "12", " 0012 ", "V-0012"].map(parseNumeroViaje), [12, 12, 12, 12, 12, 12, 12], "formas de escribir el número");
eq(["", "V-", "Córdoba", "12a", "0", "V-1-2"].map(parseNumeroViaje), [null, null, null, null, null, null], "no son números de viaje");
const v = { numero: 12, cliente: "FC LOGISTICA SA", empresa: null, origen: "Rosario", destino: "Córdoba" };
ok(coincideBusquedaViaje(v, "V-12") && coincideBusquedaViaje(v, "12"), "busca por número");
ok(!coincideBusquedaViaje(v, "1") && !coincideBusquedaViaje(v, "V-120"), "número exacto (12 ≠ 1 ni 120)");
ok(coincideBusquedaViaje(v, "cordoba") && coincideBusquedaViaje(v, "logis"), "busca texto sin acentos");
ok(coincideBusquedaViaje(v, "  "), "vacío coincide con todo");

console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTodo ok");
process.exit(fallas ? 1 : 0);
