"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Route } from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ActionButton, actionClass } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { TableShell, tableCls, tbodyCls, tdCls, thCls, theadRowCls, rowCls } from "@/components/ui/table-shell";
import { calcularLiquidacion, MODOS_LIQUIDACION, sumarAdelantos, type ModoLiquidacion } from "@/lib/liquidacion-calculo";
import { ESTADO_VIAJE_LABELS } from "@/lib/constants";

type Chofer = { id: string; nombre: string; legajo: string | null };
type ViajeDisp = {
  id: string;
  fecha: string;
  estado: string;
  origen: string;
  destino: string;
  cliente: string;
  contenedorNum: string | null;
  precio: number | null;
  precioConIva: boolean;
  precioNeto: number;
};
type AdelantoDisp = { id: string; fecha: string; descripcion: string; monto: number };

const pesos = (n: number) => `$${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fechaCorta = (s: string) => new Date(s).toLocaleDateString("es-AR", { timeZone: "UTC" });

function rangoMesAnterior() {
  const ar = new Date(Date.now() - 3 * 3600_000);
  const desde = new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth() - 1, 1));
  const hasta = new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth(), 0));
  return { desde: desde.toISOString().slice(0, 10), hasta: hasta.toISOString().slice(0, 10) };
}

export default function NuevaLiquidacionClient({ choferes }: { choferes: Chofer[] }) {
  const router = useRouter();
  const inicial = rangoMesAnterior();
  const [empleadoId, setEmpleadoId] = useState("");
  const [desde, setDesde] = useState(inicial.desde);
  const [hasta, setHasta] = useState(inicial.hasta);
  const [viajes, setViajes] = useState<ViajeDisp[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [adelantosDisp, setAdelantosDisp] = useState<AdelantoDisp[]>([]);
  const [selAdel, setSelAdel] = useState<Set<string>>(new Set());
  const [buscando, setBuscando] = useState(false);
  const [modo, setModo] = useState<ModoLiquidacion>("por_viaje");
  const [montoPorViaje, setMontoPorViaje] = useState("");
  const [porcentaje, setPorcentaje] = useState("");
  const [adelantos, setAdelantos] = useState("");
  const [notas, setNotas] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBuscando(true);
    try {
      const qs = new URLSearchParams({ empleadoId, desde, hasta });
      const [res, resAd] = await Promise.all([
        fetch(`/api/liquidaciones/viajes-disponibles?${qs}`),
        fetch(`/api/liquidaciones/adelantos-disponibles?${qs}`),
      ]);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al buscar viajes");
      const ad = await resAd.json().catch(() => []);
      if (!resAd.ok) throw new Error(ad.error || "Error al buscar adelantos");
      setViajes(data);
      setSel(new Set((data as ViajeDisp[]).map((v) => v.id)));
      // Sugerencia: todos los gastos del empleado en el período sin descontar. El monto es editable.
      const lista = ad as AdelantoDisp[];
      setAdelantosDisp(lista);
      setSelAdel(new Set(lista.map((g) => g.id)));
      const suma = sumarAdelantos(lista);
      setAdelantos(suma ? String(suma) : "");
    } catch (err) {
      setViajes(null);
      setError(err instanceof Error ? err.message : "Error al buscar viajes");
    } finally {
      setBuscando(false);
    }
  }

  const seleccionados = useMemo(() => (viajes ?? []).filter((v) => sel.has(v.id)), [viajes, sel]);

  // Vista previa: el servidor recalcula al guardar con los precios de la base.
  const preview = useMemo(() => {
    try {
      return {
        r: calcularLiquidacion(seleccionados, {
          modo,
          montoPorViaje: montoPorViaje === "" ? null : Number(montoPorViaje),
          porcentaje: porcentaje === "" ? null : Number(porcentaje),
          adelantos: adelantos === "" ? 0 : Number(adelantos),
        }),
        error: "",
      };
    } catch (err) {
      return { r: null, error: err instanceof Error ? err.message : "Cálculo inválido" };
    }
  }, [seleccionados, modo, montoPorViaje, porcentaje, adelantos]);
  const importePorId = new Map(preview.r?.detalle.map((d) => [d.id, d.importe]) ?? []);

  function toggleAdelanto(id: string) {
    const n = new Set(selAdel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSelAdel(n);
    const suma = sumarAdelantos(adelantosDisp.filter((g) => n.has(g.id)));
    setAdelantos(suma ? String(suma) : "");
  }

  function toggle(id: string) {
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function guardar() {
    setGuardando(true);
    setError("");
    try {
      const res = await fetch("/api/liquidaciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          empleadoId,
          desde,
          hasta,
          viajeIds: [...sel],
          adelantoGastoIds: [...selAdel],
          modo,
          montoPorViaje,
          porcentaje,
          adelantos,
          notas,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Error al guardar");
      router.push(`/admin/liquidaciones/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
      setGuardando(false);
    }
  }

  return (
    <>
      <Panel className="mb-5">
        <form onSubmit={buscar}>
          <PanelHeader title="1 · Chofer y período" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Campo label="Chofer" className="sm:col-span-2">
              <select
                value={empleadoId}
                onChange={(e) => {
                  setEmpleadoId(e.target.value);
                  setViajes(null);
                  setAdelantosDisp([]);
                  setSelAdel(new Set());
                }}
                required
                className={iCls}
              >
                <option value="">— Elegí un chofer —</option>
                {choferes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                    {c.legajo ? ` (leg. ${c.legajo})` : ""}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label="Desde">
              <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} required className={iCls} />
            </Campo>
            <Campo label="Hasta">
              <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} required className={iCls} />
            </Campo>
          </div>
          <button type="submit" disabled={buscando || !empleadoId} className={actionClass("dark", "md", "mt-3 w-full sm:w-auto")}>
            {buscando ? "Buscando…" : "Buscar viajes"}
          </button>
        </form>
      </Panel>

      {error && !viajes && <p className="mb-4 text-sm text-red-500">{error}</p>}

      {viajes && (
        <>
          <PanelHeader
            title={`2 · Viajes sin liquidar (${seleccionados.length}/${viajes.length})`}
            description="Estados EIR recibido, facturado o cobrado. Si el viaje no tiene fecha se usa la de alta."
            action={
              viajes.length > 0 && (
                <ActionButton
                  variant="ghost"
                  onClick={() => setSel(sel.size === viajes.length ? new Set() : new Set(viajes.map((v) => v.id)))}
                >
                  {sel.size === viajes.length ? "Ninguno" : "Todos"}
                </ActionButton>
              )
            }
          />
          {viajes.length === 0 ? (
            <EmptyState icon={Route} title="No hay viajes para liquidar" description="El chofer no tiene viajes liquidables sin liquidar en ese período." className="mb-5" />
          ) : (
            <TableShell className="mb-5">
              <table className={tableCls}>
                <thead>
                  <tr className={theadRowCls}>
                    <th className={thCls} />
                    {["Fecha", "Recorrido", "Cliente", "Contenedor", "Estado", "Precio neto", "A liquidar"].map((h) => (
                      <th key={h} className={thCls}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className={tbodyCls}>
                  {viajes.map((v) => (
                    <tr key={v.id} className={rowCls(false, sel.has(v.id) ? "" : "opacity-50")}>
                      <td className={tdCls}>
                        <input
                          type="checkbox"
                          checked={sel.has(v.id)}
                          onChange={() => toggle(v.id)}
                          aria-label="Incluir viaje"
                          className="size-4 accent-[#C9A84C]"
                        />
                      </td>
                      <td className={`${tdCls} whitespace-nowrap text-xs text-acero`}>{fechaCorta(v.fecha)}</td>
                      <td className={`${tdCls} text-navy`}>
                        {v.origen} → {v.destino}
                      </td>
                      <td className={`${tdCls} text-xs text-acero`}>{v.cliente}</td>
                      <td className={`${tdCls} font-mono text-xs text-acero`}>{v.contenedorNum ?? "—"}</td>
                      <td className={tdCls}>
                        <Pill tone="info">{ESTADO_VIAJE_LABELS[v.estado] ?? v.estado}</Pill>
                      </td>
                      <td className={`${tdCls} whitespace-nowrap`}>{v.precioNeto ? pesos(v.precioNeto) : <span className="text-amber-700">sin precio</span>}</td>
                      <td className={`${tdCls} whitespace-nowrap font-semibold text-navy`}>
                        {sel.has(v.id) && importePorId.has(v.id) ? pesos(importePorId.get(v.id)!) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableShell>
          )}

          {viajes.length > 0 && (
            <Panel>
              <PanelHeader title="3 · Cálculo" />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <Campo label="Modo">
                  <select value={modo} onChange={(e) => setModo(e.target.value as ModoLiquidacion)} className={iCls}>
                    {Object.entries(MODOS_LIQUIDACION).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </Campo>
                {modo === "por_viaje" ? (
                  <Campo label="Monto por viaje (ARS)">
                    <input type="number" min={0} step="0.01" value={montoPorViaje} onChange={(e) => setMontoPorViaje(e.target.value)} className={iCls} />
                  </Campo>
                ) : (
                  <Campo label="% del precio neto">
                    <input type="number" min={0} max={100} step="0.01" value={porcentaje} onChange={(e) => setPorcentaje(e.target.value)} className={iCls} />
                  </Campo>
                )}
                <Campo label="Adelantos a descontar (ARS)">
                  <input type="number" min={0} step="0.01" value={adelantos} onChange={(e) => setAdelantos(e.target.value)} placeholder="0" className={iCls} />
                </Campo>
                <Campo label="Notas">
                  <input value={notas} maxLength={2000} onChange={(e) => setNotas(e.target.value)} placeholder="Opcional" className={iCls} />
                </Campo>
              </div>

              {adelantosDisp.length > 0 && (
                <div className="mt-4 rounded-lg border border-navy/10 p-3">
                  <p className="mb-2 text-xs text-acero">
                    Adelantos / viáticos del chofer en el período sin descontar. Los marcados se suman al campo
                    &quot;Adelantos&quot; (podés ajustar el monto) y quedan registrados como descontados en esta liquidación.
                  </p>
                  <ul className="space-y-1 text-sm">
                    {adelantosDisp.map((g) => (
                      <li key={g.id}>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selAdel.has(g.id)}
                            onChange={() => toggleAdelanto(g.id)}
                            className="size-4 accent-[#C9A84C]"
                          />
                          <span className="text-xs text-acero">{fechaCorta(g.fecha)}</span>
                          <span className="text-navy">{g.descripcion}</span>
                          <span className="ml-auto font-semibold text-navy">{pesos(g.monto)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <dl className="mt-4 grid grid-cols-3 gap-3 rounded-lg bg-blanco p-3 text-sm">
                <div>
                  <dt className="text-xs text-acero">Subtotal ({seleccionados.length} viajes)</dt>
                  <dd className="font-semibold text-navy">{preview.r ? pesos(preview.r.subtotal) : "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-acero">Adelantos</dt>
                  <dd className="font-semibold text-navy">{preview.r ? `−${pesos(preview.r.adelantos)}` : "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-acero">Total a pagar</dt>
                  <dd className="font-heading text-lg font-bold text-navy">{preview.r ? pesos(preview.r.total) : "—"}</dd>
                </div>
              </dl>
              {preview.error && seleccionados.length > 0 && <p className="mt-2 text-xs text-amber-700">{preview.error}</p>}
              {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
              <button
                type="button"
                onClick={guardar}
                disabled={guardando || !preview.r || seleccionados.length === 0}
                className={actionClass("primary", "md", "mt-3 w-full sm:w-auto")}
              >
                {guardando ? "Guardando…" : "Guardar borrador"}
              </button>
            </Panel>
          )}
        </>
      )}
    </>
  );
}

function Campo({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 ${className ?? ""}`}>
      <span className="text-[11px] font-semibold uppercase tracking-wider text-acero">{label}</span>
      {children}
    </label>
  );
}

const iCls =
  "border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#C9A84C] transition-colors text-navy placeholder:text-gray-400 w-full bg-white";
