import { NextRequest, NextResponse } from "next/server";
import { canjearCodigo, dispositivoPorToken, estadoParaCelular } from "@/lib/dispositivos";
import { gpsPermisoValido, plataformaValida } from "@/lib/dispositivos-calculo";
import { ponerCookieDispositivo } from "@/lib/dispositivos-cookie";

/**
 * POST /api/dispositivos/alta — el celular nuevo canjea el código de alta { codigo, plataforma?,
 * instalada?, gpsPermiso? } por su token (un solo uso; vence a las 24 h). El token va en la respuesta
 * (el celular lo guarda en localStorage) y en una cookie httpOnly del path /celular.
 */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const r = await canjearCodigo(b?.codigo, {
    plataforma: plataformaValida(b?.plataforma),
    instalada: typeof b?.instalada === "boolean" ? b.instalada : undefined,
    gpsPermiso: gpsPermisoValido(b?.gpsPermiso),
  });
  if (!r) {
    return NextResponse.json(
      { error: "El código no sirve: ya se usó o venció. Pedile uno nuevo a la oficina." },
      { status: 410 }
    );
  }
  const d = await dispositivoPorToken(r.token);
  const res = NextResponse.json({ token: r.token, ...(d ? await estadoParaCelular(d) : {}) });
  ponerCookieDispositivo(res, r.token);
  return res;
}
