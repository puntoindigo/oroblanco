// Helpers del admin de celulares: validar asignación, armar el link corto de alta y su QR.
import QRCode from "qrcode";
import type { NextRequest } from "next/server";
import { prisma } from "./prisma";
import { origenPublico } from "./app-url";

const ID_RE = /^[a-z0-9]{10,40}$/i;

/** Lee y valida { vehiculoId, empleadoId } (string, "" o null). Error en texto si algo no existe. */
export async function asignacionDeBody(b: Record<string, unknown>): Promise<
  { ok: true; vehiculoId: string | null; empleadoId: string | null; patente: string | null; chofer: string | null } | { ok: false; error: string }
> {
  const id = (v: unknown) => (typeof v === "string" && ID_RE.test(v) ? v : null);
  const vehiculoId = id(b.vehiculoId);
  const empleadoId = id(b.empleadoId);
  if (!vehiculoId && !empleadoId) return { ok: false, error: "Elegí un camión o un chofer" };
  const [v, e] = await Promise.all([
    vehiculoId ? prisma.vehiculo.findUnique({ where: { id: vehiculoId }, select: { patente: true } }) : null,
    empleadoId ? prisma.empleado.findUnique({ where: { id: empleadoId }, select: { nombre: true, apellido: true } }) : null,
  ]);
  if (vehiculoId && !v) return { ok: false, error: "El camión no existe" };
  if (empleadoId && !e) return { ok: false, error: "El chofer no existe" };
  return {
    ok: true,
    vehiculoId,
    empleadoId,
    patente: v?.patente ?? null,
    chofer: e ? [e.nombre, e.apellido].filter(Boolean).join(" ") : null,
  };
}

/** Link corto de alta (/alta/CODIGO) con el dominio por el que entró el admin. */
export function linkAlta(req: NextRequest, codigo: string): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol;
  return `${origenPublico(host, proto)}/alta/${codigo}`;
}

/** QR en SVG (sin dependencias del lado del cliente). */
export function qrSvg(texto: string): Promise<string> {
  return QRCode.toString(texto, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#0F1A2E", light: "#FFFFFF" } });
}

/** Respuesta para mostrar el alta: código, link, QR y vencimiento. */
export async function respuestaAlta(req: NextRequest, id: string, codigo: string, vence: Date) {
  const link = linkAlta(req, codigo);
  return { id, codigo, link, qr: await qrSvg(link), vence: vence.toISOString() };
}
