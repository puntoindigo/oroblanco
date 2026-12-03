import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { nombreEmpleado, type DetalleViaje } from "@/lib/liquidaciones";
import { ESTADOS_LIQUIDACION, MODOS_LIQUIDACION, type EstadoLiquidacion, type ModoLiquidacion } from "@/lib/liquidacion-calculo";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import LiquidacionAcciones from "./acciones";
import { Copiable } from "@/components/ui/copiable";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

const f = (d: Date | string) => new Date(d).toLocaleDateString("es-AR", { timeZone: "UTC" });
const pesos = (n: number) => `$${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Al imprimir solo se ve el recibo (oculta sidebar, breadcrumb y acciones del layout del admin).
const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 14mm; }
  body * { visibility: hidden !important; }
  #recibo-liquidacion, #recibo-liquidacion * { visibility: visible !important; }
  #recibo-liquidacion { position: absolute; left: 0; top: 0; width: 100%; border: 0 !important; box-shadow: none !important; padding: 0 !important; }
  .no-print { display: none !important; }
}`;

export default async function LiquidacionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) notFound();

  const liq = await prisma.liquidacion.findUnique({
    where: { id },
    include: {
      empleado: { select: { nombre: true, apellido: true, cuit: true, legajo: true, categoria: true, cbu: true, alias: true } },
      adelantosGastos: {
        select: { id: true, fecha: true, descripcion: true, monto: true, nroComprobante: true },
        orderBy: { fecha: "asc" },
      },
    },
  });
  if (!liq) notFound();

  const detalle = (Array.isArray(liq.detalle) ? liq.detalle : []) as unknown as DetalleViaje[];
  const chofer = nombreEmpleado(liq.empleado);
  const estado = liq.estado as EstadoLiquidacion;
  const adelantosGastos = liq.adelantosGastos;
  const totalAdelantosGastos = Math.round(adelantosGastos.reduce((acc, g) => acc + g.monto, 0) * 100) / 100;
  // Parte de los adelantos cargada a mano (no viene de gastos registrados).
  const adelantosOtros = Math.round((liq.adelantos - totalAdelantosGastos) * 100) / 100;
  const modoTxt =
    (MODOS_LIQUIDACION[liq.modo as ModoLiquidacion] ?? liq.modo) +
    (liq.modo === "porcentaje" ? ` — ${liq.porcentaje}%` : liq.montoPorViaje != null ? ` — ${pesos(liq.montoPorViaje)}` : "");

  return (
    <PageContainer>
      <style>{PRINT_CSS}</style>
      <PageHeader
        className="no-print"
        title={`Liquidación — ${chofer}`}
        description={
          <span className="flex items-center gap-2">
            {f(liq.desde)} – {f(liq.hasta)}
            <Pill tone={estado === "pagada" ? "success" : "warning"}>{ESTADOS_LIQUIDACION[estado] ?? liq.estado}</Pill>
          </span>
        }
        actions={
          <ActionLink href="/admin/liquidaciones" variant="secondary">
            Volver
          </ActionLink>
        }
      />

      <div className="no-print">
        <LiquidacionAcciones
          id={liq.id}
          estado={estado}
          modo={liq.modo as ModoLiquidacion}
          montoPorViaje={liq.montoPorViaje}
          porcentaje={liq.porcentaje}
          adelantos={liq.adelantos}
          notas={liq.notas}
        />
      </div>

      {/* Recibo imprimible */}
      <article id="recibo-liquidacion" className="rounded-xl border border-navy/8 bg-white p-6 text-sm text-navy sm:p-8">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-navy/10 pb-4">
          <div>
            <p className="font-heading text-xl font-bold">Oro Blanco Transporte y Logística</p>
            <p className="text-xs text-acero">Recibo de liquidación de chofer</p>
          </div>
          <div className="text-right text-xs text-acero">
            <p>N° {liq.id.slice(-8).toUpperCase()}</p>
            <p>Emitido: {f(liq.createdAt)}</p>
            {liq.fechaPago && <p>Pagado: {f(liq.fechaPago)}</p>}
            <p className="font-semibold uppercase">{ESTADOS_LIQUIDACION[estado] ?? liq.estado}</p>
          </div>
        </header>

        <section className="mb-5 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
          <p>
            <span className="text-acero">Chofer:</span> <strong>{chofer}</strong>
          </p>
          <p>
            <span className="text-acero">Período:</span> {f(liq.desde)} al {f(liq.hasta)}
          </p>
          {liq.empleado.cuit && (
            <p>
              <span className="text-acero">CUIT/CUIL:</span> {liq.empleado.cuit}
            </p>
          )}
          {liq.empleado.alias && (
            <p>
              <span className="text-acero">Alias:</span> <Copiable valor={liq.empleado.alias} className="font-semibold text-navy" />
            </p>
          )}
          {liq.empleado.cbu && (
            <p>
              <span className="text-acero">CBU/CVU:</span> <Copiable valor={liq.empleado.cbu} className="text-navy" />
            </p>
          )}
          {liq.empleado.legajo && (
            <p>
              <span className="text-acero">Legajo:</span> {liq.empleado.legajo}
            </p>
          )}
          <p className="col-span-2">
            <span className="text-acero">Cálculo:</span> {modoTxt}
          </p>
        </section>

        <table className="mb-5 w-full text-sm">
          <thead>
            <tr className="border-b border-navy/15 text-left text-[11px] uppercase tracking-wider text-acero">
              <th className="py-2 pr-2">Fecha</th>
              <th className="py-2 pr-2">Recorrido</th>
              <th className="py-2 pr-2">Contenedor</th>
              {liq.modo === "porcentaje" && <th className="py-2 pr-2 text-right">Precio neto</th>}
              <th className="py-2 text-right">Importe</th>
            </tr>
          </thead>
          <tbody>
            {detalle.map((d) => (
              <tr key={d.id} className="border-b border-navy/5">
                <td className="py-1.5 pr-2 whitespace-nowrap">{f(d.fecha)}</td>
                <td className="py-1.5 pr-2">
                  {d.origen} → {d.destino}
                </td>
                <td className="py-1.5 pr-2 font-mono text-xs">{d.contenedorNum ?? "—"}</td>
                {liq.modo === "porcentaje" && <td className="py-1.5 pr-2 text-right">{pesos(d.precioNeto)}</td>}
                <td className="py-1.5 text-right">{pesos(d.importe)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {(adelantosGastos.length > 0 || liq.adelantos > 0) && (
          <section className="mb-5">
            <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-acero">Adelantos descontados</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy/15 text-left text-[11px] uppercase tracking-wider text-acero">
                  <th className="py-2 pr-2">Fecha</th>
                  <th className="py-2 pr-2">Concepto</th>
                  <th className="py-2 text-right">Monto</th>
                </tr>
              </thead>
              <tbody>
                {adelantosGastos.map((g) => (
                  <tr key={g.id} className="border-b border-navy/5">
                    <td className="py-1.5 pr-2 whitespace-nowrap">{f(g.fecha)}</td>
                    <td className="py-1.5 pr-2">
                      {g.descripcion}
                      {g.nroComprobante && <span className="ml-1 text-xs text-acero">(comp. {g.nroComprobante})</span>}
                    </td>
                    <td className="py-1.5 text-right">{pesos(g.monto)}</td>
                  </tr>
                ))}
                {adelantosOtros > 0.005 && (
                  <tr className="border-b border-navy/5">
                    <td className="py-1.5 pr-2 text-acero">—</td>
                    <td className="py-1.5 pr-2 text-acero">Otros adelantos (cargados a mano)</td>
                    <td className="py-1.5 text-right">{pesos(adelantosOtros)}</td>
                  </tr>
                )}
                {adelantosGastos.length === 0 && adelantosOtros <= 0.005 && (
                  <tr>
                    <td colSpan={3} className="py-1.5 text-xs text-acero">Sin detalle de gastos.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        )}

        <dl className="ml-auto w-full max-w-xs space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-acero">Subtotal ({liq.cantidadViajes} viajes)</dt>
            <dd>{pesos(liq.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-acero">Adelantos</dt>
            <dd>−{pesos(liq.adelantos)}</dd>
          </div>
          <div className="flex justify-between border-t border-navy/15 pt-1 text-base font-bold">
            <dt>Total</dt>
            <dd>{pesos(liq.total)}</dd>
          </div>
        </dl>

        {liq.notas && <p className="mt-5 text-xs text-acero">Notas: {liq.notas}</p>}

        <footer className="mt-16 grid grid-cols-2 gap-10 text-center text-xs text-acero">
          <div className="border-t border-navy/30 pt-1">Firma chofer</div>
          <div className="border-t border-navy/30 pt-1">Firma Oro Blanco</div>
        </footer>
      </article>
    </PageContainer>
  );
}
