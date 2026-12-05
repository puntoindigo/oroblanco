import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dispositivoPorToken, estadoParaCelular, tokenDispositivoDeHeader } from "@/lib/dispositivos";
import { bateriaValida, gpsPermisoValido, plataformaValida } from "@/lib/dispositivos-calculo";

const noAutorizado = () =>
  NextResponse.json({ error: "Este celular no está dado de alta o fue dado de baja" }, { status: 401 });

/** GET /api/dispositivos/estado — (celular, Bearer token) a quién está asignado y el viaje actual. */
export async function GET(req: NextRequest) {
  const d = await dispositivoPorToken(tokenDispositivoDeHeader(req));
  if (!d) return noAutorizado();
  return NextResponse.json(await estadoParaCelular(d), { headers: { "Cache-Control": "no-store" } });
}

/** POST /api/dispositivos/estado — (celular) informa { instalada?, gpsPermiso?, plataforma?, bateria? }. */
export async function POST(req: NextRequest) {
  const d = await dispositivoPorToken(tokenDispositivoDeHeader(req));
  if (!d) return noAutorizado();
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const gps = gpsPermisoValido(b?.gpsPermiso);
  const plataforma = plataformaValida(b?.plataforma);
  const bateria = bateriaValida(b?.bateria);
  await prisma.dispositivo.update({
    where: { id: d.id },
    data: {
      ...(typeof b?.instalada === "boolean" ? { instalada: b.instalada } : {}),
      ...(gps ? { gpsPermiso: gps } : {}),
      ...(plataforma ? { plataforma } : {}),
      ...(bateria != null ? { bateria } : {}),
    },
  });
  return NextResponse.json({ ok: true });
}
