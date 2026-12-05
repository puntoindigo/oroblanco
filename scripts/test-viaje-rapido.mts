// Tests puros (sin red ni base) del alta rápida de viajes: parser heurístico, matching y defaults.
// Uso: npx tsx scripts/test-viaje-rapido.mts
import {
  aplicarDefaults,
  borradoresDesdeIA,
  camposFaltantes,
  extraerCantidad,
  extraerContenedorNum,
  extraerCuits,
  extraerFecha,
  extraerIva,
  extraerLugares,
  extraerMonto,
  extraerTipoContenedor,
  fechaISOValida,
  formatearCuit,
  interpretarHeuristico,
  lugarDe,
  matchCliente,
  matchEmpleado,
  matchVehiculo,
  notasViaje,
  palabrasANumero,
  provinciaDe,
  type Catalogo,
} from "../lib/viaje-rapido";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};
const igual = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (${JSON.stringify(a)})`);

const HOY = "2026-12-05"; // sábado

const cat: Catalogo = {
  clientes: [
    { id: "c1", nombre: "Juan Pérez", empresa: "Agro Río Segundo S.A.", cuit: "23-35250140-9" },
    { id: "c2", nombre: "Flete Express", empresa: null, cuit: "30711111112" },
    { id: "c3", nombre: "Marta Gómez", empresa: "Molinos Cañuelas SRL", cuit: null },
    { id: "c4", nombre: "Carlos Torres", empresa: null, cuit: null },
  ],
  empleados: [
    { id: "e1", nombre: "Ramón", apellido: "Torres", activo: true, vehiculoId: "v1" },
    { id: "e2", nombre: "Pedro", apellido: "Lezcano", activo: true, vehiculoId: null },
    { id: "e3", nombre: "Luis", apellido: "Gómez", activo: true, vehiculoId: "v2" },
    { id: "e4", nombre: "Ana", apellido: "Gómez", activo: false, vehiculoId: null },
  ],
  vehiculos: [
    { id: "v1", patente: "AB 123 CD", marca: "Scania", modelo: "R450", tipo: "Tractor", activo: true },
    { id: "v2", patente: "AAA111", marca: "Iveco", modelo: "Stralis", tipo: "Camión", activo: true },
    { id: "v3", patente: "AC456EF", marca: "Randon", modelo: "Semi", tipo: "Semi", activo: true },
  ],
};

// ── Números en palabras
igual(palabrasANumero("un millón cuatrocientos"), 1_400_000, "un millón cuatrocientos");
igual(palabrasANumero("un millón cuatrocientos mil"), 1_400_000, "un millón cuatrocientos mil");
igual(palabrasANumero("un millón y medio"), 1_500_000, "un millón y medio");
igual(palabrasANumero("dos millones"), 2_000_000, "dos millones");
igual(palabrasANumero("ochocientos cincuenta mil"), 850_000, "ochocientos cincuenta mil");
igual(palabrasANumero("un millón doscientos cincuenta"), 1_250_000, "un millón doscientos cincuenta");
igual(palabrasANumero("ochocientas lucas"), 800_000, "lucas = mil");
igual(palabrasANumero("tres"), 3, "tres");
igual(palabrasANumero("hola"), null, "no es número");

// ── Montos
igual(extraerMonto("3 Fc de Flete a Córdoba 1.400.000 cada viaje"), 1_400_000, "1.400.000");
igual(extraerMonto("$1400000 por viaje"), 1_400_000, "$1400000");
igual(extraerMonto("son 1,4 millones"), 1_400_000, "1,4 millones");
igual(extraerMonto("850 mil + iva"), 850_000, "850 mil");
igual(extraerMonto("un millón cuatrocientos más IVA cada uno"), 1_400_000, "un millón cuatrocientos (palabras)");
igual(extraerMonto("1.250.000,50 final"), 1_250_000.5, "con decimales");
igual(extraerMonto("CUIT 23-35250140-9, 3 viajes"), null, "el CUIT no es un monto");
igual(extraerMonto("tres viajes el 15/12"), null, "sin monto");
igual(extraerMonto("ruta AB123CD"), null, "la patente no es un monto");

// ── Cantidad
igual(extraerCantidad("3 Fc de Flete a Córdoba"), 3, "3 Fc");
igual(extraerCantidad("Tres viajes a Río Segundo"), 3, "tres viajes");
igual(extraerCantidad("2 contenedores de 40"), 2, "2 contenedores");
igual(extraerCantidad("x4 a Mendoza"), 4, "x4");
igual(extraerCantidad("flete a Córdoba 1.400.000 cada viaje"), 1, "sin cantidad → 1");
igual(extraerCantidad("50 viajes"), 20, "tope");

// ── IVA
igual(extraerIva("1.400.000 más IVA"), false, "más IVA");
igual(extraerIva("1.400.000 + IVA"), false, "+IVA");
igual(extraerIva("con IVA incluido"), true, "con IVA");
igual(extraerIva("1.400.000"), null, "sin decir");

// ── Fechas (hoy = sábado 5/12/2026)
igual(extraerFecha("mañana", HOY), "2026-12-06", "mañana");
igual(extraerFecha("pasado mañana", HOY), "2026-12-07", "pasado mañana");
igual(extraerFecha("hoy a la tarde", HOY), HOY, "hoy");
igual(extraerFecha("el lunes", HOY), "2026-12-07", "lunes");
igual(extraerFecha("el sábado", HOY), "2026-12-12", "mismo día de semana = la próxima");
igual(extraerFecha("el 15/12", HOY), "2026-12-15", "dd/mm");
igual(extraerFecha("el 2/1", HOY), "2027-01-02", "dd/mm ya pasado → año que viene");
igual(extraerFecha("20 de diciembre", HOY), "2026-12-20", "20 de diciembre");
igual(extraerFecha("el 3", HOY), "2027-01-03", "el 3 (ya pasó) → mes que viene");
igual(extraerFecha("cargar a la mañana", HOY), null, "a la mañana no es fecha");
igual(extraerFecha("CUIT 23-35250140-9", HOY), null, "el CUIT no es fecha");

// ── CUIT / contenedor
igual(extraerCuits("para el CUIT 23-35250140-9"), ["23352501409"], "CUIT con guiones");
igual(extraerCuits("cuit 30711111112"), ["30711111112"], "CUIT pegado");
igual(formatearCuit("23352501409"), "23-35250140-9", "formatear CUIT");
igual(extraerContenedorNum("cont MSKU 123456-7"), "MSKU1234567", "nro contenedor");
igual(extraerTipoContenedor("un 40 HC"), "40HC", "40 HC");
igual(extraerTipoContenedor("contenedor de 20"), "20DV", "contenedor de 20");
igual(extraerTipoContenedor("3 viajes a 40 km"), null, "40 km no es contenedor");

// ── Lugares
igual(provinciaDe("cordoba"), "Córdoba", "provincia normalizada");
igual(provinciaDe("CABA"), "Ciudad Autónoma de Buenos Aires", "alias CABA");
igual(lugarDe("Río Segundo"), { provincia: "Córdoba", localidad: "Río Segundo" }, "localidad → provincia");
igual(extraerLugares("3 Fc de Flete a Córdoba").destino, { provincia: "Córdoba", localidad: null }, "destino provincia");
igual(extraerLugares("Tres viajes a Río Segundo").destino, { provincia: "Córdoba", localidad: "Río Segundo" }, "destino localidad");
{
  const l = extraerLugares("de Rosario a Mendoza");
  igual(l.origen, { provincia: "Santa Fe", localidad: "Rosario" }, "de X a Y: origen");
  igual(l.destino, { provincia: "Mendoza", localidad: null }, "de X a Y: destino");
}
igual(extraerLugares("desde Zárate a Río Cuarto, Córdoba").destino, { provincia: "Córdoba", localidad: "Río Cuarto" }, "localidad + provincia se funden");
igual(extraerLugares("flete a Villa Cañás").destinoTexto, "Villa Cañás", "destino desconocido queda como texto");

// ── Matching
igual(matchCliente(cat.clientes, { cuit: "23-35250140-9" }).item?.id, "c1", "cliente por CUIT");
igual(matchCliente(cat.clientes, { texto: "molinos cañuelas" }).item?.id, "c3", "cliente por empresa");
igual(matchCliente(cat.clientes, { texto: "Molinos" }).item?.id, "c3", "cliente por parte del nombre");
igual(matchCliente(cat.clientes, { texto: "nadie" }).item, null, "cliente inexistente");
igual(matchEmpleado(cat.empleados, "Torres con el tractor").item?.id, "e1", "chofer por apellido");
igual(matchEmpleado(cat.empleados, "Gómez").item?.id, "e3", "apellido repetido: gana el activo");
igual(matchEmpleado(cat.empleados, "Ana Gómez").item?.id, "e4", "nombre + apellido desempata");
igual(matchEmpleado(cat.empleados, "Pedro").item, null, "solo nombre de pila no alcanza");
igual(matchVehiculo(cat.vehiculos, { texto: "con el AB123CD" }).item?.id, "v1", "vehículo por patente");
igual(matchVehiculo(cat.vehiculos, { patente: "aaa-111" }).item?.id, "v2", "patente normalizada");

// ── Mensajes completos
{
  const b = aplicarDefaults(interpretarHeuristico("3 Fc de Flete a Córdoba 1.400.000 cada viaje", cat, HOY), cat);
  igual(b.cantidad, 3, "msg1 cantidad");
  igual(b.destino, "Córdoba", "msg1 destino");
  igual([b.origen, b.origenLocalidad], ["Santa Fe", "Rosario"], "msg1 origen default");
  igual(b.precio, 1_400_000, "msg1 precio");
  igual(b.clienteId, null, "msg1 sin cliente");
  igual(camposFaltantes(b), ["cliente"], "msg1 falta cliente");
}
{
  const texto =
    "Tres viajes a Río Segundo para el CUIT 23-35250140-9, un millón cuatrocientos más IVA cada uno, mañana, Torres con el tractor de siempre";
  const b = aplicarDefaults(interpretarHeuristico(texto, cat, HOY), cat);
  igual(b.cantidad, 3, "msg2 cantidad");
  igual(b.clienteId, "c1", "msg2 cliente por CUIT");
  igual([b.destino, b.destinoLocalidad], ["Córdoba", "Río Segundo"], "msg2 destino");
  igual(b.precio, 1_400_000, "msg2 precio");
  igual(b.precioConIva, false, "msg2 más IVA");
  igual(b.fecha, "2026-12-06", "msg2 mañana");
  igual(b.empleadoId, "e1", "msg2 chofer Torres (no el cliente Torres)");
  igual(b.vehiculoId, "v1", "msg2 vehículo habitual del chofer");
  igual(camposFaltantes(b), [], "msg2 completo");
}
{
  const b = interpretarHeuristico("2 viajes de Rosario a Mendoza el lunes, 1,5 millones en total, Lezcano con el AAA111, un 40HC", cat, HOY);
  igual(b.precio, 750_000, "total dividido por cantidad");
  igual(b.vehiculoId, "v2", "patente dicha gana");
  igual(b.empleadoId, "e2", "chofer Lezcano");
  igual(b.tipoContenedor, "40HC", "contenedor");
  igual(b.tipoCarga, "Contenedor", "tipo de carga por contenedor");
  igual(b.fecha, "2026-12-07", "lunes");
}

// ── Respuesta de la IA validada contra el catálogo
{
  const base = interpretarHeuristico("3 viajes a Río Segundo CUIT 23-35250140-9 con AC456EF", cat, HOY);
  const [b] = borradoresDesdeIA(
    {
      viajes: [
        {
          cantidad: 3,
          clienteId: "c2", // la IA se equivocó: el CUIT dice c1
          cliente: "Flete Express",
          destinoProvincia: "Cordoba",
          destinoLocalidad: "Río Segundo",
          precio: "1.400.000",
          precioConIva: false,
          empleadoId: "inexistente",
          chofer: "Torres",
          vehiculoId: "v1",
          fecha: "2026-12-06",
        },
      ],
    },
    cat,
    base,
    HOY
  );
  igual(b.clienteId, "c1", "IA: el CUIT del texto corrige el cliente");
  igual(b.destino, "Córdoba", "IA: provincia normalizada");
  igual(b.precio, 1_400_000, "IA: precio en texto");
  igual(b.empleadoId, "e1", "IA: id inválido → match por apellido");
  igual(b.vehiculoId, "v3", "IA: la patente del texto gana");
}
{
  const out = borradoresDesdeIA({ viajes: [{ cantidad: 2, destinoProvincia: "Mendoza" }, { destinoProvincia: "Salta" }] }, cat, interpretarHeuristico("", cat, HOY), HOY);
  igual(out.map((b) => [b.cantidad, b.destino]), [[2, "Mendoza"], [1, "Salta"]], "IA: varios borradores");
}
igual(borradoresDesdeIA({ nada: 1 }, cat, interpretarHeuristico("", cat, HOY), HOY), [], "IA: respuesta sin viajes");

// ── Notas
igual(
  notasViaje({ origenLocalidad: "Rosario", destinoLocalidad: "Río Segundo", notas: null }, "3 viajes"),
  "Origen: Rosario\nDestino: Río Segundo\nPedido: «3 viajes»",
  "notas con localidades y pedido"
);

// ── Fecha AAAA-MM-DD que exista (el alta devolvía 500 con mes 13 y corría 30/02 a marzo)
ok(fechaISOValida("2026-12-05"), "fecha normal válida");
ok(fechaISOValida("2028-02-29"), "29/02 de año bisiesto válida");
ok(!fechaISOValida("2026-02-29"), "29/02 de año no bisiesto inválida");
ok(!fechaISOValida("2026-13-01"), "mes 13 inválido");
ok(!fechaISOValida("2026-02-30"), "30/02 inválido");
ok(!fechaISOValida("2026-00-10"), "mes 0 inválido");
ok(!fechaISOValida("2026-04-31"), "31/04 inválido");
ok(!fechaISOValida("05/12/2026"), "otro formato inválido");
ok(!fechaISOValida(""), "vacío inválido");

console.log(fallas ? `\n${fallas} FALLAS` : "\nTodo ok");
process.exit(fallas ? 1 : 0);
