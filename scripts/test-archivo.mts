// Tests puros (sin red ni base) del archivo de viajes y del permiso de Plata en el asistente.
// Uso: npx tsx scripts/test-archivo.mts
import {
  datosArchivo,
  esPlaceholder,
  MOTIVO_ARCHIVO_MANUAL,
  motivoPlaceholder,
  NO_ARCHIVADO,
  normalizarMotivo,
  nroFactura,
  verArchivados,
  whereListadoViajes,
} from "../lib/viajes-archivo";
import { esHerramientaPlata, NOMBRES_HERRAMIENTAS, respuestaSinAccesoPlata } from "../lib/consulta";
import { wherePorFacturar } from "../lib/facturar";
import * as script from "./archivar-placeholders.mjs";

let fallas = 0;
const ok = (c: unknown, m: string) => {
  console.log(c ? "ok:" : "FALLA:", m);
  if (!c) fallas++;
};
const igual = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (${JSON.stringify(a)})`);

// ── Filtro: aplica un `where` simple ({ campo: valor }, AND) a filas en memoria ──
type Fila = { id: string; origen: string; destino: string; archivado: boolean };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function cumple(f: Record<string, any>, w: Record<string, any>): boolean {
  return Object.entries(w).every(([k, v]) => {
    if (k === "AND") return (v as Record<string, unknown>[]).every((x) => cumple(f, x));
    if (!(k in f)) return true; // condiciones sobre relaciones: fuera de este test
    return f[k] === v;
  });
}
const filas: Fila[] = [
  { id: "real", origen: "Rosario", destino: "Córdoba", archivado: false },
  { id: "ph1", origen: "Sin registrar", destino: "Sin registrar", archivado: true },
  { id: "ph2", origen: "Sin registrar", destino: "Sin registrar", archivado: true },
  { id: "a-mano", origen: "Rosario", destino: "Rosario", archivado: true },
];
const ids = (w: Record<string, unknown>) => filas.filter((f) => cumple(f, w)).map((f) => f.id);

igual(ids(NO_ARCHIVADO), ["real"], "NO_ARCHIVADO deja solo los no archivados");
igual(ids(whereListadoViajes(false)), ["real"], "listado por defecto: sin archivados");
igual(ids(whereListadoViajes(true)), ["ph1", "ph2", "a-mano"], "chip Archivados: solo archivados");
ok(verArchivados("1") && !verArchivados(undefined) && !verArchivados("0") && verArchivados(["1"]), "?archivados=1");

// Por facturar (lib/facturar.ts) excluye archivados.
const wpf = wherePorFacturar() as { AND: Record<string, unknown>[] };
ok(wpf.AND.some((c) => JSON.stringify(c) === JSON.stringify(NO_ARCHIVADO)), "wherePorFacturar incluye archivado: false");
ok((wherePorFacturar(true) as { AND: Record<string, unknown>[] }).AND.some((c) => (c as { archivado?: boolean }).archivado === false), "wherePorFacturar(incluirOtros) también");

// ── Placeholders y motivos ──
ok(esPlaceholder({ origen: "Sin registrar", destino: "Sin registrar" }), "placeholder");
ok(esPlaceholder({ origen: " Sin registrar ", destino: "Sin registrar" }), "placeholder con espacios");
ok(!esPlaceholder({ origen: "Sin registrar", destino: "Córdoba" }), "solo origen no es placeholder");
igual(nroFactura({ tipo: "A", puntoVenta: "3", numero: "171" }), "A 0003-00000171", "nro de factura");
igual(
  motivoPlaceholder({ tipo: "A", puntoVenta: "0003", numero: "00000171" }),
  "Cargado automáticamente desde la factura A 0003-00000171; sin origen/destino",
  "motivo con factura"
);
const fs = [
  { tipo: "A", puntoVenta: "0003", numero: "00000171" },
  { tipo: "B", puntoVenta: 1, numero: 42 },
  null,
];
for (const f of fs) igual(script.motivoPlaceholder(f), motivoPlaceholder(f), `script y lib dan el mismo motivo (${f ? nroFactura(f) : "sin factura"})`);
igual(
  script.facturaDe({ facturas: [], facturasViaje: [{ factura: { tipo: "A", puntoVenta: "3", numero: "9", movimiento: "emitida" } }] })?.numero,
  "9",
  "script: factura por el puente FacturaViaje"
);
igual(script.facturaDe({ facturas: [], facturasViaje: [] }), null, "script: sin factura");

// ── PATCH: archivar / desarchivar ──
igual(datosArchivo({ archivado: true, archivadoMotivo: "  cargado dos veces " }), { archivado: true, archivadoMotivo: "cargado dos veces" }, "archivar con motivo");
igual(datosArchivo({ archivado: true }), { archivado: true, archivadoMotivo: MOTIVO_ARCHIVO_MANUAL }, "archivar sin motivo");
igual(datosArchivo({ archivado: false, archivadoMotivo: "x" }), { archivado: false, archivadoMotivo: null }, "desarchivar borra el motivo");
igual(datosArchivo({}), undefined, "sin archivado no toca nada");
igual(datosArchivo({ archivado: "si" }), undefined, "valor raro no toca nada");
ok(normalizarMotivo("x".repeat(400)).length === 300, "motivo recortado a 300");

// ── Asistente: herramientas de montos sin acceso a Plata ──
const plata = NOMBRES_HERRAMIENTAS.filter(esHerramientaPlata);
igual(plata, ["facturado", "cobrado", "gastos", "ganancia", "deudores", "por_facturar"], "herramientas de montos");
ok(!esHerramientaPlata("viajes") && !esHerramientaPlata("vencimientos") && !esHerramientaPlata("en_curso"), "cantidades no son de Plata");
const r = respuestaSinAccesoPlata("facturado");
ok(r.titulo === "Sin acceso" && !/\$\d/.test(r.texto) && r.lineas.length === 0, "respuesta sin acceso no tiene montos");

if (fallas) {
  console.error(`\n${fallas} falla(s)`);
  process.exit(1);
}
console.log("\ntodo ok");
