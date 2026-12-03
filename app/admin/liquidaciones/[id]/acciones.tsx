"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ActionButton, actionClass } from "@/components/ui/action";
import { MODOS_LIQUIDACION, type EstadoLiquidacion, type ModoLiquidacion } from "@/lib/liquidacion-calculo";

type Props = {
  id: string;
  estado: EstadoLiquidacion;
  modo: ModoLiquidacion;
  montoPorViaje: number | null;
  porcentaje: number | null;
  adelantos: number;
  notas: string | null;
};

const hoy = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

export default function LiquidacionAcciones(p: Props) {
  const router = useRouter();
  const [modo, setModo] = useState<ModoLiquidacion>(p.modo);
  const [montoPorViaje, setMontoPorViaje] = useState(p.montoPorViaje?.toString() ?? "");
  const [porcentaje, setPorcentaje] = useState(p.porcentaje?.toString() ?? "");
  const [adelantos, setAdelantos] = useState(p.adelantos ? p.adelantos.toString() : "");
  const [notas, setNotas] = useState(p.notas ?? "");
  const [fechaPago, setFechaPago] = useState(hoy());
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  async function llamar(url: string, init: RequestInit, despues?: (data: { aviso?: string | null }) => void) {
    setOcupado(true);
    setError("");
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Error");
      if (despues) despues(data);
      else router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setOcupado(false);
    }
  }

  const imprimir = (
    <ActionButton variant="secondary" size="md" onClick={() => window.print()}>
      <Printer /> Imprimir recibo
    </ActionButton>
  );

  if (p.estado !== "borrador") {
    return <div className="mb-5 flex flex-wrap gap-2">{imprimir}</div>;
  }

  return (
    <Panel className="mb-5">
      <PanelHeader title="Borrador" description="Podés ajustar el cálculo; el total lo recalcula el servidor." action={imprimir} />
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
        <Campo label="Adelantos (ARS)">
          <input type="number" min={0} step="0.01" value={adelantos} onChange={(e) => setAdelantos(e.target.value)} placeholder="0" className={iCls} />
        </Campo>
        <Campo label="Notas">
          <input value={notas} maxLength={2000} onChange={(e) => setNotas(e.target.value)} className={iCls} />
        </Campo>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <button
          type="button"
          disabled={ocupado}
          className={actionClass("dark", "md")}
          onClick={() =>
            llamar(`/api/liquidaciones/${p.id}`, {
              method: "PATCH",
              body: JSON.stringify({ modo, montoPorViaje, porcentaje, adelantos, notas }),
            })
          }
        >
          Recalcular y guardar
        </button>
        <span className="mx-2 hidden h-8 border-l border-navy/10 sm:inline-block" />
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-acero">Fecha de pago</span>
          <input type="date" value={fechaPago} onChange={(e) => setFechaPago(e.target.value)} className={`${iCls} w-40`} />
        </label>
        <button
          type="button"
          disabled={ocupado}
          className={actionClass("primary", "md")}
          onClick={() => {
            if (!confirm("¿Marcar como pagada? Se recalcula con los precios actuales de los viajes, se registra un gasto de sueldos por el total y ya no se podrá editar.")) return;
            llamar(`/api/liquidaciones/${p.id}/pagar`, { method: "POST", body: JSON.stringify({ fecha: fechaPago }) }, (data) => {
              if (data.aviso) alert(data.aviso);
              router.refresh();
            });
          }}
        >
          Marcar pagada
        </button>
        <button
          type="button"
          disabled={ocupado}
          className={actionClass("danger", "md", "ml-auto")}
          onClick={() => {
            if (!confirm("¿Borrar el borrador? Los viajes quedan libres para otra liquidación.")) return;
            llamar(`/api/liquidaciones/${p.id}`, { method: "DELETE" }, () => router.push("/admin/liquidaciones"));
          }}
        >
          Borrar borrador
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
    </Panel>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-acero">{label}</span>
      {children}
    </label>
  );
}

const iCls =
  "border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#C9A84C] transition-colors text-navy placeholder:text-gray-400 w-full bg-white";
