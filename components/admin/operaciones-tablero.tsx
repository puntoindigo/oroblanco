"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ESTADO_VIAJE_COLORS, ESTADO_VIAJE_LABELS } from "@/lib/constants";
import { fechaAR } from "@/lib/imagen-cliente";
import type { TarjetaViaje } from "@/lib/rentabilidad";
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, MapPin, Package, Truck } from "lucide-react";
import { actionClass } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { FormMessage } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { formatNumeroViaje } from "@/lib/viaje-numero";

const OPERATIVAS = ["PENDIENTE", "EN_CURSO", "EN_TPR", "EIR_RECIBIDO", "FACTURADO", "COBRADO"];
const EXTRA = ["PRESUPUESTO", "CANCELADO"];

function hace(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

export default function OperacionesTablero({ tarjetas, incluyeExtra }: { tarjetas: TarjetaViaje[]; incluyeExtra: boolean }) {
  const router = useRouter();
  // Cambios optimistas de estado hasta que llegan los datos refrescados del servidor.
  const [override, setOverride] = useState<Record<string, string>>({});
  const lista = tarjetas.map((t) =>
    override[t.id] && override[t.id] !== t.estado ? { ...t, estado: override[t.id], alertas: [] } : t
  );
  const [moviendo, setMoviendo] = useState<string | null>(null);
  const [error, setError] = useState("");

  const columnas = incluyeExtra ? ["PRESUPUESTO", ...OPERATIVAS, "CANCELADO"] : OPERATIVAS;
  const conAlertas = lista.filter((t) => t.alertas.length > 0);

  async function mover(t: TarjetaViaje, estado: string) {
    setMoviendo(t.id);
    setError("");
    setOverride((o) => ({ ...o, [t.id]: estado }));
    try {
      const res = await fetch(`/api/viajes/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado }),
      });
      if (!res.ok) throw new Error();
      router.refresh();
    } catch {
      setOverride((o) => {
        const n = { ...o };
        delete n[t.id];
        return n;
      });
      setError("No se pudo cambiar el estado. Probá de nuevo.");
    } finally {
      setMoviendo(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <p className="text-sm text-acero">
          {lista.filter((t) => OPERATIVAS.includes(t.estado) && t.estado !== "COBRADO").length} viajes activos
          {conAlertas.length > 0 && (
            <span className="ml-2 font-semibold text-red-600">· {conAlertas.length} con alertas</span>
          )}
        </p>
        <Link
          href={incluyeExtra ? "/admin/operaciones" : "/admin/operaciones?todos=1"}
          className={actionClass("secondary")}
        >
          {incluyeExtra ? "Ocultar presupuestos y cancelados" : "Ver presupuestos y cancelados"}
        </Link>
      </div>

      {error && <FormMessage>{error}</FormMessage>}

      {conAlertas.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-red-700">
            <AlertTriangle className="size-3.5" aria-hidden /> Alertas
          </p>
          <ul className="space-y-1">
            {conAlertas.map((t) => (
              <li key={t.id} className="text-sm text-red-800">
                <Link href={`/admin/viajes/${t.id}`} className="font-semibold hover:underline">
                  {t.cliente} · {t.ruta}
                </Link>{" "}
                — {t.alertas.join(" · ")}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
        {columnas.map((col) => {
          const items = lista.filter((t) => t.estado === col);
          const idx = OPERATIVAS.indexOf(col);
          return (
            <div key={col} className="flex max-h-[75vh] w-[85vw] max-w-72 shrink-0 snap-start flex-col rounded-xl border border-navy/8 bg-white/60 sm:w-72">
              <div className="flex items-center justify-between border-b border-navy/8 px-3 py-2.5">
                <Pill className={ESTADO_VIAJE_COLORS[col]}>{ESTADO_VIAJE_LABELS[col] ?? col}</Pill>
                <span className="rounded-full bg-navy/8 px-2 text-xs font-semibold tabular-nums text-navy-light">{items.length}</span>
              </div>
              <div className="p-2 space-y-2 overflow-y-auto">
                {items.length === 0 && <p className="rounded-lg border border-dashed border-navy/12 px-2 py-4 text-center text-xs text-acero/70">Sin viajes</p>}
                {items.map((t) => (
                  <div
                    key={t.id}
                    className={cn(
                      "rounded-lg border bg-white p-3 text-sm shadow-[0_1px_2px_rgba(15,26,46,0.04)]",
                      t.alertas.length ? "border-red-200" : "border-navy/8",
                      moviendo === t.id && "opacity-60"
                    )}
                  >
                    <Link href={`/admin/viajes/${t.id}`} className="block truncate font-semibold text-navy hover:underline">
                      {t.cliente}
                    </Link>
                    <p className="truncate text-xs text-acero">
                      <span className="font-mono font-semibold text-navy-light">{formatNumeroViaje(t.numero)}</span> · {t.ruta}
                    </p>
                    <div className="mt-2 space-y-1 text-xs text-acero [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-acero/70">
                      {t.fecha && <p className="flex items-center gap-1.5"><CalendarDays aria-hidden /> {fechaAR(t.fecha, false)}</p>}
                      {t.contenedor && <p className="flex items-center gap-1.5 font-mono"><Package aria-hidden /> {t.contenedor}</p>}
                      {(t.chofer || t.camion) && (
                        <p className="flex items-center gap-1.5 truncate"><Truck aria-hidden /> <span className="truncate">{[t.camion, t.chofer].filter(Boolean).join(" · ")}</span></p>
                      )}
                      {t.ubicacionAt && <p className="flex items-center gap-1.5"><MapPin aria-hidden /> GPS {hace(t.ubicacionAt)}</p>}
                    </div>
                    {(t.eirs > 0 || t.alertas.length > 0) && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {t.eirs > 0 && (
                          <Pill tone="info">
                            {t.eirs} EIR{t.eirs > 1 ? "s" : ""}
                          </Pill>
                        )}
                        {t.eirsSinRevisar > 0 && (
                          <Pill tone="warning">EIR sin revisar</Pill>
                        )}
                        {t.alertas.map((a) => (
                          <Pill key={a} tone="danger">
                            <AlertTriangle className="size-3" aria-hidden /> {a}
                          </Pill>
                        ))}
                      </div>
                    )}
                    <div className="mt-3 flex items-center gap-1">
                      <button
                        disabled={idx <= 0 || moviendo !== null}
                        onClick={() => mover(t, OPERATIVAS[idx - 1])}
                        className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-navy/12 text-navy-light hover:bg-blanco disabled:opacity-30"
                        title={idx > 0 ? `Volver a ${ESTADO_VIAJE_LABELS[OPERATIVAS[idx - 1]]}` : undefined}
                        aria-label="Estado anterior"
                      >
                        <ChevronLeft className="size-4" aria-hidden />
                      </button>
                      <select
                        value={t.estado}
                        disabled={moviendo !== null}
                        onChange={(e) => mover(t, e.target.value)}
                        className="h-9 min-w-0 flex-1 rounded-lg border border-navy/12 bg-white px-2 text-xs text-navy focus:border-oro focus:outline-none"
                        aria-label="Cambiar estado"
                      >
                        {[...EXTRA.slice(0, 1), ...OPERATIVAS, ...EXTRA.slice(1)].map((e) => (
                          <option key={e} value={e}>{ESTADO_VIAJE_LABELS[e] ?? e}</option>
                        ))}
                      </select>
                      <button
                        disabled={idx < 0 || idx >= OPERATIVAS.length - 1 || moviendo !== null}
                        onClick={() => mover(t, OPERATIVAS[idx + 1])}
                        className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-navy/12 text-navy-light hover:bg-blanco disabled:opacity-30"
                        title={idx >= 0 && idx < OPERATIVAS.length - 1 ? `Pasar a ${ESTADO_VIAJE_LABELS[OPERATIVAS[idx + 1]]}` : undefined}
                        aria-label="Estado siguiente"
                      >
                        <ChevronRight className="size-4" aria-hidden />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
