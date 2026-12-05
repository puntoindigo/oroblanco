import { getSession } from "@/lib/session";
import { resumenPlata } from "@/lib/reportes";
import { csvPlata, parsePeriodo, rangoPeriodo } from "@/lib/reportes-calculo";
import { noAutorizado, respuestaCsv } from "@/lib/reportes-http";

export const dynamic = "force-dynamic";

/** GET /api/reportes/plata?periodo=hoy|semana|mes|mes-anterior|anio → CSV con los movimientos y totales de Plata. */
export async function GET(req: Request) {
  if (!(await getSession())) return noAutorizado();
  const periodo = parsePeriodo(new URL(req.url).searchParams.get("periodo"));
  const rango = rangoPeriodo(periodo);
  const r = await resumenPlata(rango);
  const csv = csvPlata(r.movimientos, {
    facturado: r.facturado.total,
    cobrado: r.cobrado.total,
    porCobrar: r.porCobrar.total,
    gastos: r.gastos.total,
    margen: r.margen.margen,
  });
  return respuestaCsv(csv, `plata-${periodo}-${rango.gte.toISOString().slice(0, 10)}`);
}
