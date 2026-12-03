import { digitosTel } from "@/lib/tarifas-calculo";
import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ErrorValidacion,
  MAX_PRESUPUESTOS_POR_HORA,
  validarPresupuestoPublico,
} from "@/lib/tarifas-calculo";

/** Tamaño máximo del body del formulario público (los campos validados suman ~3 KB). */
const MAX_BODY_BYTES = 16_384;

function ipDe(req: NextRequest): string | null {
  const xff = req.headers.get("x-forwarded-for");
  const ip = xff?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || "";
  return ip ? ip.slice(0, 64) : null;
}

/** Hash con sal de la IP: sirve para el límite anti-spam sin guardar la IP en claro. */
function hashIp(ip: string): string {
  // En producción la sal sale de Vercel (IP_HASH_SALT); la de respaldo es solo para desarrollo local.
  const sal = process.env.IP_HASH_SALT || (process.env.NODE_ENV === "production" ? "" : "oroblanco-dev");
  if (!sal) throw new Error("IP_HASH_SALT no configurada");
  return createHash("sha256").update(`${sal}:${ip}`).digest("hex");
}

export async function POST(req: NextRequest) {
  try {
    const largo = Number(req.headers.get("content-length") ?? 0);
    if (largo > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Solicitud demasiado grande" }, { status: 413 });
    }
    const texto = await req.text();
    if (texto.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Solicitud demasiado grande" }, { status: 413 });
    }
    let body: unknown;
    try {
      body = JSON.parse(texto);
    } catch {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }

    const url = new URL(req.url);
    const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
    const datos = validarPresupuestoPublico({
      ...b,
      utmSource: url.searchParams.get("utm_source") ?? b.utmSource,
      utmCampaign: url.searchParams.get("utm_campaign") ?? b.utmCampaign,
    });

    // Anti-spam: como máximo N presupuestos por teléfono o por IP en la última hora.
    const ip = ipDe(req);
    const ipHash = ip ? hashIp(ip) : null;
    const desde = new Date(Date.now() - 3_600_000);
    const telFin = digitosTel(datos.telefono).slice(-10);

    // Chequeo y alta en una transacción con lock: una ráfaga en paralelo no puede pasar toda junta.
    // El teléfono se compara normalizado (últimos 10 dígitos) para que "+54 341 …" y "341-…" cuenten igual.
    const viaje = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('presupuesto-publico'))`;
      const recientes = await tx.viaje.findMany({
        where: { createdAt: { gte: desde }, estado: "PRESUPUESTO", trackingToken: null },
        select: { clienteTel: true, origenIpHash: true },
        take: 500,
      });
      const mismos = recientes.filter(
        (r) => (ipHash && r.origenIpHash === ipHash) || (telFin.length >= 6 && digitosTel(r.clienteTel).slice(-10) === telFin)
      ).length;
      if (mismos >= MAX_PRESUPUESTOS_POR_HORA) return null;

      return tx.viaje.create({
      data: {
        estado: "PRESUPUESTO",
        cliente: datos.nombre,
        empresa: datos.empresa,
        clienteTel: datos.telefono,
        clienteEmail: datos.email,
        origen: datos.origen,
        destino: datos.destino,
        tipoCarga: datos.tipoCarga,
        tipoContenedor: datos.tipoContenedor,
        pesoVgm: datos.peso,
        fechaSolicitud: datos.fechaEstimada,
        mensaje: datos.mensaje,
        utmSource: datos.utmSource,
        utmCampaign: datos.utmCampaign,
        origenIpHash: ipHash,
      },
      select: { id: true },
    });
    });
    if (!viaje) {
      return NextResponse.json(
        { error: "Recibimos varias solicitudes seguidas. Probá de nuevo en un rato o llamanos." },
        { status: 429 }
      );
    }

    // Sin notificación por mail ni WhatsApp (decisión del dueño): el presupuesto aparece en el admin.

    return NextResponse.json({ ok: true, id: viaje.id });
  } catch (err) {
    if (err instanceof ErrorValidacion) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[presupuesto]", err instanceof Error ? err.message : "error");
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
