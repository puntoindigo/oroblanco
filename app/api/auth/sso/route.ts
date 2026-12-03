import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PI_SESSION_COOKIE_NAME, signPiSession, verifySsoTicket } from "@/lib/pi-session";
import { esDominioPropio, hostDe } from "@/lib/app-url";

const SESION_SEGUNDOS = 7 * 24 * 60 * 60; // igual que accounts

/**
 * GET /api/auth/sso?ticket=<t>&next=/admin/...
 * Canjea el ticket de un solo uso de accounts por una cookie pi_session propia de este dominio.
 * Solo en el dominio propio (en *.puntoindigo.com la cookie del ecosistema ya llega sola).
 */
export async function GET(req: NextRequest) {
  const host = hostDe(req.headers.get("host"));
  const base = `https://${host}`;
  const fallar = () => NextResponse.redirect(`${base}/admin/login?error=sso`, 303);

  const secret = process.env.PI_SESSION_SECRET;
  if (!secret || !esDominioPropio(host)) return fallar();

  const ticket = req.nextUrl.searchParams.get("ticket") ?? "";
  const payload = verifySsoTicket(ticket, secret, host);
  if (!payload) return fallar();

  // Un solo uso: el nonce queda registrado (PK única). Un segundo canje del mismo ticket falla.
  try {
    await prisma.configSecreto.create({ data: { clave: `sso-nonce:${payload.nonce}`, valor: "1" } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fallar();
    throw e;
  }
  // Limpieza: los nonces solo importan durante la vida del ticket (60 s).
  void prisma.configSecreto
    .deleteMany({ where: { clave: { startsWith: "sso-nonce:" }, updatedAt: { lt: new Date(Date.now() - 3600_000) } } })
    .catch(() => null);

  const cookie = signPiSession(
    {
      email: payload.email,
      name: payload.name ?? null,
      picture: payload.picture ?? null,
      role: payload.role,
      adminProjects: payload.adminProjects,
      exp: Math.floor(Date.now() / 1000) + SESION_SEGUNDOS,
    },
    secret
  );

  const nextRaw = req.nextUrl.searchParams.get("next") ?? "/admin";
  const next = /^\/admin(?:[/?#]|$)/.test(nextRaw) && !nextRaw.startsWith("//") ? nextRaw : "/admin";

  const res = NextResponse.redirect(`${base}${next}`, 303);
  res.cookies.set(PI_SESSION_COOKIE_NAME, cookie, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESION_SEGUNDOS,
  });
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("Cache-Control", "no-store");
  return res;
}
