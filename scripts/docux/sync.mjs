#!/usr/bin/env node
// Sincroniza el estado TPR de los vehículos: lee DocUX (solo lectura) y manda el resultado al admin.
//   node scripts/docux/sync.mjs          → sincroniza
//   node scripts/docux/sync.mjs --prueba → muestra lo que mandaría, sin mandar nada
// Credenciales (Administrador de credenciales de Windows de esta PC):
//   oroblanco-docux       usuario y contraseña de DocUX
//   oroblanco-docux-sync  clave para el admin (la misma que TPR_SYNC_SECRET en Vercel)
import { leerDocux } from "./docux-leer.mjs";
import { credencialDocux } from "./credencial.mjs";

const ADMIN = process.env.OROBLANCO_URL || "https://oroblanco.puntoindigo.com";
const prueba = process.argv.includes("--prueba");

const corto = (s) =>
  /p[oó]liza/i.test(s) ? "Póliza"
  : /c[eé]dula/i.test(s) ? "Cédula"
  : /vtv|rto|t[eé]cnica/i.test(s) ? "VTV/RTO"
  : /licencia/i.test(s) ? "Licencia de conducir"
  : /inducci[oó]n/i.test(s) ? "Inducción anual"
  : /\bART\b/.test(s) ? "ART con nómina"
  : /seguro de vida/i.test(s) ? "Seguro de vida obligatorio"
  : s.split(/[.(]/)[0].trim().slice(0, 60);
const fecha = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : null);
const hoy = new Date().toISOString().slice(0, 10);

export function vehiculosDesdeDocux(filas) {
  const porPatente = new Map();
  for (const f of filas) {
    if (!f.VehiculoPatente || !/veh[ií]culo/i.test(f.UbicacionDocumentacionDenominacion || "")) continue;
    const patente = String(f.VehiculoPatente).replace(/\s/g, "").toUpperCase();
    const a = f.Archivo || {};
    const estado = a.EstadoDenominacion || "Sin cargar";
    const vto = a.FechaVencimiento ? a.FechaVencimiento.slice(0, 10) : null;
    const vencido = f.AplicaVencimiento && vto && vto < hoy;
    const ok = /aprobad/i.test(estado) && !vencido;
    const lista = porPatente.get(patente) ?? [];
    lista.push({ doc: corto(f.DocumentacionDenominacion || "Documento"), ok, estado: vencido ? "Vencido" : estado, vto, motivo: a.MotivoRechazo });
    porPatente.set(patente, lista);
  }
  return [...porPatente].map(([patente, docs]) => {
    const problemas = docs.filter((d) => !d.ok);
    const detalle = problemas.length
      ? problemas.map((d) => `${d.doc}: ${d.estado}${d.motivo ? ` (${d.motivo})` : ""}`).join(" · ")
      : docs.map((d) => `${d.doc} aprobada${d.vto ? ` hasta ${fecha(d.vto)}` : ""}`).join(" · ");
    const poliza = docs.filter((d) => d.doc === "Póliza" && d.vto).sort((a, b) => b.vto.localeCompare(a.vto))[0];
    return { patente, estado: problemas.length ? "pendiente" : "habilitado", detalle, polizaVence: poliza?.vto ?? null };
  });
}

/** Documentos de la empresa (Entidad) y de las personas (licencia, inducción…), con su estado en DocUX. */
export function documentosDesdeDocux(filas) {
  const out = [];
  for (const f of filas) {
    const ubic = f.UbicacionDocumentacionDenominacion || "";
    if (f.VehiculoPatente) continue; // los de vehículo van por `vehiculos`
    const ambito = /^entidad$/i.test(ubic.trim()) ? "empresa" : "persona";
    const a = f.Archivo || {};
    const vto = a.FechaVencimiento ? a.FechaVencimiento.slice(0, 10) : null;
    const vencido = f.AplicaVencimiento && vto && vto < hoy;
    const estado = vencido ? "Vencido" : a.EstadoDenominacion || "Sin cargar";
    out.push({
      ambito,
      ente: String(f.DenominacionEnte || "").trim() || "(sin nombre)",
      dni: f.PersonaNroDocumento ? String(f.PersonaNroDocumento) : null,
      doc: corto(f.DocumentacionDenominacion || "Documento"),
      estado,
      aprobado: /aprobad/i.test(a.EstadoDenominacion || "") && !vencido,
      vence: vto,
      motivo: a.MotivoRechazo || null,
    });
  }
  return out;
}

async function main() {
  const filas = await leerDocux();
  if (!Array.isArray(filas)) throw new Error("DocUX devolvió algo inesperado");
  const vehiculos = vehiculosDesdeDocux(filas);
  if (!vehiculos.length) throw new Error("DocUX no devolvió vehículos: no se sincroniza (para no marcar todo como 'falta alta')");
  const payload = { vehiculos, completo: true, documentos: documentosDesdeDocux(filas) };
  if (prueba) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  const { clave } = credencialDocux("oroblanco-docux-sync");
  const r = await fetch(`${ADMIN}/api/tpr/docux`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${clave}` },
    body: JSON.stringify(payload),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`El admin respondió ${r.status}: ${j.error ?? ""}`);
  const cambios = j.cambios?.map((c) => `${c.patente}: ${c.antes ?? "sin indicar"} → ${c.despues}`) ?? [];
  console.log(`${new Date().toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour12: false })} · ${vehiculos.length} vehículos leídos de DocUX · ${cambios.length} cambio(s)`);
  for (const c of cambios) console.log("  " + c);
  if (j.sinAdmin?.length) console.log(`  En DocUX y no en el admin: ${j.sinAdmin.join(", ")}`);
  if (j.sinLegajo?.length) console.log(`  Personas de DocUX sin legajo en el admin: ${j.sinLegajo.join(", ")}`);
  for (const d of payload.documentos.filter((d) => !d.aprobado)) console.log(`  TPR ${d.ente}: ${d.doc} ${d.estado}`);
  // Seguro de cada vehículo activo según el admin (póliza + pago) y la póliza que tiene DocUX.
  const SEG = { al_dia: "al día", por_vencer: "por vencer", vencido: "PÓLIZA VENCIDA", sin_seguro: "SIN PÓLIZA", sin_cupones: "sin cupones cargados", impago: "CUOTA IMPAGA" };
  for (const c of j.control ?? []) {
    if (c.seguro === "al_dia" && !(c.polizaDocux && (!c.polizaAdmin || c.polizaDocux > c.polizaAdmin))) continue;
    const extra = [
      c.polizaAdmin && `póliza hasta ${fecha(c.polizaAdmin)}`,
      c.impagas && `${c.impagas} cuota(s) vencida(s) sin pagar`,
      c.pagoHasta && `próxima cuota ${fecha(c.pagoHasta)}`,
      c.polizaDocux && (!c.polizaAdmin || c.polizaDocux > c.polizaAdmin) && `en DocUX hay póliza hasta ${fecha(c.polizaDocux)} (cargala en el admin)`,
    ].filter(Boolean).join(" · ");
    console.log(`  Seguro ${c.patente}: ${SEG[c.seguro] ?? c.seguro}${extra ? ` · ${extra}` : ""}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(`${new Date().toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour12: false })} · ERROR: ${e.message}`);
    process.exit(1);
  });
}
