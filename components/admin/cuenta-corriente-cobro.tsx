"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Pendiente = { id: string; comprobante: string; fecha: string; pendiente: number; dias: number; viaje: string | null };

const inputCls =
  "border border-gray-200 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#C9A84C] text-[#0F1A2E] placeholder:text-gray-400";
const labelCls = "text-[#4A5568] text-xs font-medium uppercase tracking-wider";
const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const r2 = (n: number) => Math.round(n * 100) / 100;

function hoyISO() {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
}

export default function CuentaCorrienteCobro({
  clienteId,
  pendientes,
  tipos,
}: {
  clienteId: string;
  pendientes: Pendiente[];
  tipos: Record<string, string>;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [monto, setMonto] = useState("");
  const [aplic, setAplic] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  const montoNum = Number(monto.replace(",", "."));
  const aplicado = useMemo(
    () => r2(Object.values(aplic).reduce((s, v) => s + (Number(v.replace(",", ".")) || 0), 0)),
    [aplic]
  );

  /** Reparte el monto en las facturas más viejas primero. */
  function autoAplicar() {
    let resto = Number.isFinite(montoNum) ? montoNum : 0;
    const nuevo: Record<string, string> = {};
    for (const p of [...pendientes].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
      if (resto <= 0) break;
      const m = r2(Math.min(resto, p.pendiente));
      nuevo[p.id] = String(m);
      resto = r2(resto - m);
    }
    setAplic(nuevo);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setOk("");
    if (!Number.isFinite(montoNum) || montoNum <= 0) return setError("Ingresá un monto válido.");
    if (aplicado > montoNum + 0.01) return setError("Lo aplicado supera el monto del cobro.");
    const fd = new FormData(e.currentTarget);
    setGuardando(true);
    try {
      const res = await fetch("/api/cuenta-corriente/cobros", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clienteId,
          fecha: fd.get("fecha"),
          monto: montoNum,
          tipo: fd.get("tipo"),
          nroCheque: fd.get("nroCheque"),
          fechaAcreditacion: fd.get("fechaAcreditacion") || null,
          notas: fd.get("notas"),
          aplicaciones: Object.entries(aplic)
            .map(([facturaId, v]) => ({ facturaId, monto: Number(v.replace(",", ".")) || 0 }))
            .filter((a) => a.monto > 0),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "No se pudo registrar el cobro");
      setOk(`Cobro registrado · ${pesos(d.aplicado ?? 0)} aplicado a facturas.`);
      setMonto("");
      setAplic({});
      setAbierto(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar el cobro");
    } finally {
      setGuardando(false);
    }
  }

  if (!abierto) {
    return (
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="bg-[#C9A84C] text-[#0F1A2E] font-bold px-5 py-2.5 rounded text-sm hover:bg-[#E8C96A]"
        >
          + Registrar cobro
        </button>
        {ok && <span className="text-sm text-green-700">{ok}</span>}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="bg-white rounded-xl border border-gray-100 p-5 space-y-4">
      <h2 className="font-semibold text-[#0F1A2E]">Registrar cobro</h2>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Fecha *</label>
          <input name="fecha" type="date" required defaultValue={hoyISO()} className={inputCls} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Monto *</label>
          <input
            inputMode="decimal"
            required
            value={monto}
            onChange={(e) => setMonto(e.target.value.replace(/[^\d.,]/g, ""))}
            placeholder="0,00"
            className={inputCls}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Forma *</label>
          <select name="tipo" defaultValue="transferencia" className={inputCls}>
            {Object.entries(tipos).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Nº cheque / operación</label>
          <input name="nroCheque" maxLength={50} className={inputCls} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Acreditación</label>
          <input name="fechaAcreditacion" type="date" className={inputCls} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={labelCls}>Notas</label>
          <input name="notas" maxLength={2000} className={inputCls} />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <span className={labelCls}>Aplicar a facturas</span>
          <button type="button" onClick={autoAplicar} className="text-xs text-[#1E3A5F] hover:underline">
            Repartir automático (más viejas primero)
          </button>
        </div>
        {pendientes.length === 0 ? (
          <p className="text-sm text-[#4A5568]">No hay facturas pendientes: el cobro queda a cuenta.</p>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {pendientes.map((p) => (
                <tr key={p.id} className="border-t border-gray-100">
                  <td className="py-2 pr-2 font-mono text-xs whitespace-nowrap">{p.comprobante}</td>
                  <td className="py-2 pr-2 text-xs text-[#4A5568] hidden sm:table-cell">
                    {new Date(p.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" })} · {p.dias} días{p.viaje ? ` · ${p.viaje}` : ""}
                  </td>
                  <td className="py-2 pr-2 text-right whitespace-nowrap">{pesos(p.pendiente)}</td>
                  <td className="py-2 w-36">
                    <input
                      inputMode="decimal"
                      value={aplic[p.id] ?? ""}
                      onChange={(e) => setAplic((a) => ({ ...a, [p.id]: e.target.value.replace(/[^\d.,]/g, "") }))}
                      placeholder="0"
                      aria-label={`Aplicar a ${p.comprobante}`}
                      className={`${inputCls} w-full text-right`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className={`mt-2 text-xs ${aplicado > (montoNum || 0) + 0.01 ? "text-red-600" : "text-[#4A5568]"}`}>
          Aplicado {pesos(aplicado)} de {pesos(Number.isFinite(montoNum) ? montoNum : 0)}
          {Number.isFinite(montoNum) && montoNum - aplicado > 0.01 ? ` · ${pesos(r2(montoNum - aplicado))} queda a cuenta` : ""}
        </p>
      </div>

      {error && <p className="text-red-600 text-xs">{error}</p>}
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={guardando}
          className="bg-[#C9A84C] text-[#0F1A2E] font-bold px-6 py-2.5 rounded text-sm hover:bg-[#E8C96A] disabled:opacity-60"
        >
          {guardando ? "Guardando…" : "Guardar cobro"}
        </button>
        <button type="button" onClick={() => setAbierto(false)} className="border border-gray-200 text-[#4A5568] px-5 py-2.5 rounded text-sm hover:bg-gray-50">
          Cancelar
        </button>
      </div>
    </form>
  );
}
