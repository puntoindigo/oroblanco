import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      nombre, empresa, telefono, email,
      origen, destino, tipoCarga, peso,
      fechaEstimada, mensaje,
    } = body;

    if (!nombre || !telefono || !origen || !destino || !tipoCarga) {
      return NextResponse.json({ error: "Faltan campos obligatorios" }, { status: 400 });
    }

    const url = new URL(req.url);
    const utmSource = url.searchParams.get("utm_source") ?? body.utmSource ?? null;
    const utmCampaign = url.searchParams.get("utm_campaign") ?? body.utmCampaign ?? null;

    const viaje = await prisma.viaje.create({
      data: {
        estado: "PRESUPUESTO",
        cliente: nombre,
        empresa: empresa || null,
        clienteTel: telefono,
        clienteEmail: email || null,
        origen,
        destino,
        tipoCarga,
        pesoVgm: peso ? parseFloat(peso) : null,
        fechaSolicitud: fechaEstimada ? new Date(fechaEstimada) : null,
        mensaje: mensaje || null,
        utmSource,
        utmCampaign,
      },
    });

    // Sin notificación por mail ni WhatsApp (decisión del dueño): el presupuesto aparece en el admin.

    return NextResponse.json({ ok: true, id: viaje.id });
  } catch (err) {
    console.error("[presupuesto]", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
