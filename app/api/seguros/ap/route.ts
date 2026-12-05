import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { parseFechaDoc } from "@/lib/vencimientos";

const ID_RE = /^[a-z0-9]{10,40}$/i;
const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/**
 * Carga simple del seguro de Accidentes Personales: un documento "seguro_ap" por chofer elegido,
 * con compañía, nº de póliza, vigencia hasta y (opcional) fecha e importe del último pago.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "JSON inválido" }, { status: 400 });

  const ids = Array.isArray(b.empleadoIds) ? [...new Set(b.empleadoIds.filter((x): x is string => typeof x === "string" && ID_RE.test(x)))] : [];
  if (!ids.length) return NextResponse.json({ error: "Elegí al menos un chofer" }, { status: 400 });
  if (ids.length > 200) return NextResponse.json({ error: "Demasiados choferes" }, { status: 400 });
  const vencimiento = parseFechaDoc(b.vencimiento);
  if (!vencimiento || vencimiento === "invalida") return NextResponse.json({ error: "Falta la vigencia (hasta cuándo cubre)" }, { status: 400 });
  const fecha = parseFechaDoc(b.fecha);
  if (fecha === "invalida") return NextResponse.json({ error: "Fecha de pago inválida" }, { status: 400 });
  const montoTxt = b.monto != null && b.monto !== "" ? String(b.monto).replace(/\./g, "").replace(",", ".") : "";
  const monto = montoTxt ? Number(montoTxt) : null;
  if (monto != null && (!Number.isFinite(monto) || monto < 0 || monto > 1e10)) return NextResponse.json({ error: "Importe inválido" }, { status: 400 });
  const emisor = texto(b.emisor, 120);
  const numero = texto(b.numero, 60);

  const existentes = await prisma.empleado.findMany({ where: { id: { in: ids } }, select: { id: true } });
  if (existentes.length !== ids.length) return NextResponse.json({ error: "Algún chofer no existe" }, { status: 400 });

  const nombre = `Seguro AP${emisor ? ` — ${emisor}` : ""}${numero ? ` (póliza ${numero})` : ""}`.slice(0, 200);
  const r = await prisma.documento.createMany({
    data: ids.map((empleadoId) => ({
      tipo: "seguro_ap",
      nombre,
      emisor,
      numero,
      vencimiento,
      fecha,
      monto,
      empleadoId,
      notas: "Cargado desde Seguros",
    })),
  });
  return NextResponse.json({ creados: r.count }, { status: 201 });
}
