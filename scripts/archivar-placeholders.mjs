#!/usr/bin/env node
// Archiva los viajes placeholder "Sin registrar → Sin registrar" que el seed viejo (prisma/seed-migrate-clientes.mjs,
// fase 3) creó solos, uno por factura emitida sin viaje. Las facturas NO se tocan: siguen contando en Plata.
// Idempotente: solo toca los que todavía no están archivados.
//
// Uso:
//   DATABASE_URL=postgresql://… node scripts/archivar-placeholders.mjs              (dry-run: solo muestra)
//   DATABASE_URL=postgresql://… node scripts/archivar-placeholders.mjs --aplicar    (escribe, en una transacción)
//   Si el host de DATABASE_URL no es localhost hace falta además --confirmar-produccion.
//
// Motivo: "Cargado automáticamente desde la factura <tipo> <pv>-<nro>; sin origen/destino" (mismo texto que
// motivoPlaceholder() de lib/viajes-archivo.ts). Requiere el schema con Viaje.archivado (db push del deploy).
import { pathToFileURL } from "node:url";

export const SIN_REGISTRAR = "Sin registrar";

export function nroFactura(f) {
  const pv = String(f.puntoVenta).replace(/\D/g, "").padStart(4, "0");
  const nro = String(f.numero).replace(/\D/g, "").padStart(8, "0");
  return `${String(f.tipo).trim()} ${pv}-${nro}`;
}

export function motivoPlaceholder(f) {
  return f
    ? `Cargado automáticamente desde la factura ${nroFactura(f)}; sin origen/destino`
    : "Cargado automáticamente; sin factura ni origen/destino";
}

/** Factura que originó el placeholder: la emitida directa (Factura.viajeId) o por el puente FacturaViaje. */
export function facturaDe(v) {
  const todas = [...(v.facturas ?? []), ...(v.facturasViaje ?? []).map((fv) => fv.factura)];
  return todas.find((f) => f && f.movimiento === "emitida") ?? todas[0] ?? null;
}

function salir(msg, code = 1) {
  (code ? console.error : console.log)(msg);
  process.exit(code);
}

async function main() {
  const args = process.argv.slice(2);
  const conocidos = new Set(["--aplicar", "--dry-run", "--confirmar-produccion", "--help"]);
  for (const a of args) if (!conocidos.has(a)) salir(`Opción desconocida: ${a}`);
  if (args.includes("--help")) {
    salir("Uso: DATABASE_URL=… node scripts/archivar-placeholders.mjs [--aplicar] [--confirmar-produccion]", 0);
  }
  if (args.includes("--aplicar") && args.includes("--dry-run")) salir("Elegí --dry-run o --aplicar, no los dos.");
  const APLICAR = args.includes("--aplicar");

  // DATABASE_URL tiene que venir explícita: se lee ANTES de cargar Prisma (que lee .env por su cuenta).
  const DB_URL = process.env.DATABASE_URL;
  if (!DB_URL || !DB_URL.trim()) salir("DATABASE_URL no está definida. Pasala explícita: DATABASE_URL=postgresql://… node scripts/archivar-placeholders.mjs");
  let host;
  try {
    host = new URL(DB_URL).hostname.replace(/^\[|\]$/g, "");
  } catch {
    salir("DATABASE_URL no es una URL válida.");
  }
  const esLocal = ["localhost", "127.0.0.1", "::1"].includes(host);
  if (!esLocal && !args.includes("--confirmar-produccion")) {
    salir(`DATABASE_URL apunta a ${host} (no es localhost). Si es a propósito, agregá --confirmar-produccion.`);
  }

  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });
  const SELECT_FACTURA = { id: true, tipo: true, puntoVenta: true, numero: true, movimiento: true };

  try {
    const where = { origen: SIN_REGISTRAR, destino: SIN_REGISTRAR, archivado: false };
    const [total, yaArchivados, viajes] = await Promise.all([
      prisma.viaje.count(),
      prisma.viaje.count({ where: { origen: SIN_REGISTRAR, destino: SIN_REGISTRAR, archivado: true } }),
      prisma.viaje.findMany({
        where,
        select: {
          id: true, numero: true, estado: true, cliente: true, fecha: true,
          facturas: { select: SELECT_FACTURA },
          facturasViaje: { select: { factura: { select: SELECT_FACTURA } } },
        },
        orderBy: { numero: "asc" },
      }),
    ]);

    console.log(`Base: ${host} · ${APLICAR ? "APLICAR" : "dry-run (no escribe; --aplicar para guardar)"}`);
    console.log(`Viajes: ${total} en total · ${viajes.length} placeholders a archivar · ${yaArchivados} ya archivados`);
    const plan = viajes.map((v) => ({ id: v.id, numero: v.numero, motivo: motivoPlaceholder(facturaDe(v)), v }));
    for (const p of plan) {
      const fecha = p.v.fecha ? p.v.fecha.toISOString().slice(0, 10) : "sin fecha";
      console.log(`  V-${String(p.numero).padStart(4, "0")} ${p.v.estado} ${fecha} ${p.v.cliente} → ${p.motivo}`);
    }
    if (!plan.length) return console.log("Nada para archivar.");
    if (!APLICAR) return console.log("Dry-run: no se escribió nada.");

    const n = await prisma.$transaction(async (tx) => {
      let hechos = 0;
      for (const p of plan) {
        // `archivado: false` en el where: si otra corrida ya lo archivó, no se pisa el motivo.
        const r = await tx.viaje.updateMany({ where: { id: p.id, ...where }, data: { archivado: true, archivadoMotivo: p.motivo } });
        hechos += r.count;
      }
      return hechos;
    }, { timeout: 120_000 });
    console.log(`Listo: ${n} viajes archivados. Las facturas no se tocaron.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e) => {
    console.error("ERROR:", e);
    process.exit(1);
  });
}
