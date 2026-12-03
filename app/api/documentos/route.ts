import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { parseFechaDoc, TIPOS_DOCUMENTO } from "@/lib/vencimientos";

function urlValida(u: unknown): string | null | "invalida" {
  if (!u) return null;
  const s = String(u).trim();
  if (!s) return null;
  try {
    const p = new URL(s);
    return p.protocol === "https:" || p.protocol === "http:" ? s.slice(0, 2000) : "invalida";
  } catch {
    return "invalida";
  }
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const empleadoId = searchParams.get("empleadoId");
  const vehiculoId = searchParams.get("vehiculoId");
  const viajeId = searchParams.get("viajeId");
  const tipo = searchParams.get("tipo");

  const docs = await prisma.documento.findMany({
    where: {
      ...(empleadoId ? { empleadoId } : {}),
      ...(vehiculoId ? { vehiculoId } : {}),
      ...(viajeId ? { viajeId } : {}),
      ...(tipo ? { tipo } : {}),
    },
    include: {
      empleado: { select: { id: true, nombre: true, apellido: true } },
      vehiculo: { select: { id: true, patente: true, modelo: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(docs);
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  const tipo = String(body.tipo ?? "").trim();
  const nombre = String(body.nombre ?? "").trim().slice(0, 200);
  if (!tipo || !nombre) return NextResponse.json({ error: "tipo y nombre son requeridos" }, { status: 400 });
  if (!TIPOS_DOCUMENTO[tipo]) return NextResponse.json({ error: "Tipo de documento desconocido" }, { status: 400 });

  const fecha = parseFechaDoc(body.fecha);
  const vencimiento = parseFechaDoc(body.vencimiento);
  if (fecha === "invalida") return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  if (vencimiento === "invalida") return NextResponse.json({ error: "Vencimiento inválido (DD/MM/AAAA)" }, { status: 400 });
  const url = urlValida(body.url);
  if (url === "invalida") return NextResponse.json({ error: "URL de archivo inválida" }, { status: 400 });
  const monto = body.monto != null && body.monto !== "" ? parseFloat(String(body.monto)) : null;

  const doc = await prisma.documento.create({
    data: {
      tipo,
      nombre,
      url,
      fecha,
      vencimiento,
      monto: monto != null && Number.isFinite(monto) ? monto : null,
      empleadoId: body.empleadoId ? String(body.empleadoId) : null,
      vehiculoId: body.vehiculoId ? String(body.vehiculoId) : null,
      viajeId: body.viajeId ? String(body.viajeId) : null,
      notas: body.notas ? String(body.notas).slice(0, 2000) : null,
    },
  });
  return NextResponse.json(doc, { status: 201 });
}
