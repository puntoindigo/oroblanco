import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { clientePorCuit, validarCliente } from "@/lib/clientes";
import { digitosCuit } from "@/lib/cuit";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const q = req.nextUrl.searchParams.get("q") ?? "";
  const clientes = await prisma.cliente.findMany({
    where: q
      ? {
          OR: [
            { nombre: { contains: q, mode: "insensitive" } },
            { empresa: { contains: q, mode: "insensitive" } },
            ...(digitosCuit(q).length >= 4 ? [{ cuit: { contains: digitosCuit(q) } }] : []),
          ],
        }
      : undefined,
    orderBy: { nombre: "asc" },
    take: 50,
    include: { _count: { select: { viajes: true } } },
  });
  return NextResponse.json(clientes);
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  const v = validarCliente(body as Record<string, unknown>);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  if (v.datos.cuit) {
    const existente = await clientePorCuit(v.datos.cuit);
    if (existente) return NextResponse.json({ error: "Ya hay un cliente con ese CUIT", cliente: existente }, { status: 409 });
  }
  const cliente = await prisma.cliente.create({ data: v.datos });
  return NextResponse.json(cliente, { status: 201 });
}
