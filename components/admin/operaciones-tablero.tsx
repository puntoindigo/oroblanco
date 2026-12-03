"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ESTADO_VIAJE_COLORS, ESTADO_VIAJE_LABELS } from "@/lib/constants";
import { fechaAR } from "@/lib/imagen-cliente";
import type { TarjetaViaje } from "@/lib/rentabilidad";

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
        <p className="text-sm text-[#4A5568]">
          {lista.filter((t) => OPERATIVAS.includes(t.estado) && t.estado !== "COBRADO").length} viajes activos
          {conAlertas.length > 0 && (
            <span className="ml-2 text-red-600 font-semibold">· {conAlertas.length} con alertas</span>
          )}
        </p>
        <Link
          href={incluyeExtra ? "/admin/operaciones" : "/admin/operaciones?todos=1"}
          className="text-xs border border-gray-200 bg-white text-[#4A5568] px-3 py-2 rounded hover:bg-gray-50 transition-colors"
        >
          {incluyeExtra ? "Ocultar presupuestos y cancelados" : "Ver presupuestos y cancelados"}
        </Link>
      </div>

      {error && <p className="text-red-500 text-xs">{error}</p>}

      {conAlertas.length > 0 && (
        <div className="bg-red-50 border border-red-100 rounded-xl p-4">
          <p className="text-xs font-semibold text-red-700 uppercase tracking-wider mb-2">Alertas</p>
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

      <div className="flex gap-3 overflow-x-auto pb-4">
        {columnas.map((col) => {
          const items = lista.filter((t) => t.estado === col);
          const idx = OPERATIVAS.indexOf(col);
          return (
            <div key={col} className="w-72 shrink-0 bg-gray-50 rounded-xl border border-gray-100 flex flex-col max-h-[75vh]">
              <div className="px-3 py-2.5 flex items-center justify-between border-b border-gray-100">
                <span className={`text-xs font-semibold px-2 py-0.5 rounded ${ESTADO_VIAJE_COLORS[col] ?? ""}`}>
                  {ESTADO_VIAJE_LABELS[col] ?? col}
                </span>
                <span className="text-xs text-[#4A5568]">{items.length}</span>
              </div>
              <div className="p-2 space-y-2 overflow-y-auto">
                {items.length === 0 && <p className="text-xs text-gray-400 px-1 py-2">Sin viajes</p>}
                {items.map((t) => (
                  <div
                    key={t.id}
                    className={`bg-white rounded-lg border p-3 text-sm ${t.alertas.length ? "border-red-200" : "border-gray-100"} ${
                      moviendo === t.id ? "opacity-60" : ""
                    }`}
                  >
                    <Link href={`/admin/viajes/${t.id}`} className="font-semibold text-[#0F1A2E] hover:underline block truncate">
                      {t.cliente}
                    </Link>
                    <p className="text-xs text-[#4A5568] truncate">{t.ruta}</p>
                    <div className="mt-2 space-y-0.5 text-xs text-[#4A5568]">
                      {t.fecha && <p>📅 {fechaAR(t.fecha, false)}</p>}
                      {t.contenedor && <p className="font-mono">📦 {t.contenedor}</p>}
                      {(t.chofer || t.camion) && (
                        <p className="truncate">🚛 {[t.camion, t.chofer].filter(Boolean).join(" · ")}</p>
                      )}
                      {t.ubicacionAt && <p>📍 GPS {hace(t.ubicacionAt)}</p>}
                    </div>
                    {(t.eirs > 0 || t.alertas.length > 0) && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {t.eirs > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                            {t.eirs} EIR{t.eirs > 1 ? "s" : ""}
                          </span>
                        )}
                        {t.eirsSinRevisar > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">EIR sin revisar</span>
                        )}
                        {t.alertas.map((a) => (
                          <span key={a} className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                            ⚠ {a}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="mt-2 flex items-center gap-1">
                      <button
                        disabled={idx <= 0 || moviendo !== null}
                        onClick={() => mover(t, OPERATIVAS[idx - 1])}
                        className="text-xs border border-gray-200 rounded px-2 py-1 hover:bg-gray-50 disabled:opacity-30"
                        title={idx > 0 ? `Volver a ${ESTADO_VIAJE_LABELS[OPERATIVAS[idx - 1]]}` : undefined}
                        aria-label="Estado anterior"
                      >
                        ←
                      </button>
                      <select
                        value={t.estado}
                        disabled={moviendo !== null}
                        onChange={(e) => mover(t, e.target.value)}
                        className="flex-1 text-xs border border-gray-200 rounded px-1 py-1 text-[#0F1A2E] bg-white"
                        aria-label="Cambiar estado"
                      >
                        {[...EXTRA.slice(0, 1), ...OPERATIVAS, ...EXTRA.slice(1)].map((e) => (
                          <option key={e} value={e}>{ESTADO_VIAJE_LABELS[e] ?? e}</option>
                        ))}
                      </select>
                      <button
                        disabled={idx < 0 || idx >= OPERATIVAS.length - 1 || moviendo !== null}
                        onClick={() => mover(t, OPERATIVAS[idx + 1])}
                        className="text-xs border border-gray-200 rounded px-2 py-1 hover:bg-gray-50 disabled:opacity-30"
                        title={idx >= 0 && idx < OPERATIVAS.length - 1 ? `Pasar a ${ESTADO_VIAJE_LABELS[OPERATIVAS[idx + 1]]}` : undefined}
                        aria-label="Estado siguiente"
                      >
                        →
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
