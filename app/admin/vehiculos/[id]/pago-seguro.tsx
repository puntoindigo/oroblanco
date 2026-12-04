"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CuotaSeguro, PagoRegistrado } from "@/lib/documento-vehiculo";

const f = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { timeZone: "UTC" });
const pesos = (n: number | null) => (n != null ? `$ ${n.toLocaleString("es-AR", { maximumFractionDigits: 2 })}` : "");
const hoyISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

const CLASES = [
  { tipo: "seguro_vehiculo", label: "Póliza" },
  { tipo: "cupon_seguro", label: "Cupón (cuota a pagar)" },
  { tipo: "pago_seguro", label: "Comprobante de pago" },
];

type DocSeguro = { id: string; tipo: string; nombre: string; tieneArchivo: boolean };

/**
 * Cuotas del seguro: los cupones dicen cuándo vence cada cuota; los pagos (comprobante subido o
 * declarado acá) las van cancelando de la más vieja a la más nueva.
 */
export default function CuotasSeguro({
  vehiculoId,
  cuotas,
  pagos,
  docs,
}: {
  vehiculoId: string;
  cuotas: CuotaSeguro[];
  pagos: PagoRegistrado[];
  docs: DocSeguro[];
}) {
  const router = useRouter();
  const [form, setForm] = useState(false);
  const [fecha, setFecha] = useState(hoyISO());
  const [monto, setMonto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const hoy = hoyISO();

  async function pedir(url: string, init: RequestInit) {
    setOcupado(true);
    setError("");
    const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } }).catch(() => null);
    setOcupado(false);
    if (!res?.ok) {
      const j = await res?.json().catch(() => ({}));
      setError(j?.error ?? "No se pudo guardar: probá de nuevo.");
      return false;
    }
    router.refresh();
    return true;
  }

  async function registrarPago(e: React.FormEvent) {
    e.preventDefault();
    const ok = await pedir("/api/documentos", {
      method: "POST",
      body: JSON.stringify({
        tipo: "pago_seguro",
        nombre: `Pago del seguro declarado (sin comprobante)`,
        fecha,
        monto: monto.replace(/\./g, "").replace(",", ".") || null,
        vehiculoId,
        notas: "Cargado a mano desde la ficha del vehículo",
      }),
    });
    if (ok) {
      setForm(false);
      setMonto("");
    }
  }

  const quitarPago = (p: PagoRegistrado) =>
    p.documentoId
      ? pedir(`/api/documentos/${p.documentoId}`, { method: "DELETE" })
      : pedir(`/api/vehiculos/${vehiculoId}`, { method: "PATCH", body: JSON.stringify({ seguroPagoHasta: "" }) });

  return (
    <div className="mt-2 space-y-2 text-xs">
      {cuotas.length > 0 ? (
        <div>
          <p className="font-semibold">Cuotas (según los cupones)</p>
          <ul className="mt-1 space-y-0.5">
            {cuotas.map((c, i) => {
              const vencida = !c.pagada && c.vence.slice(0, 10) < hoy;
              return (
                <li key={c.documentoId ?? i} className="flex flex-wrap gap-x-2">
                  <span className="w-20">{f(c.vence)}</span>
                  <span className="w-24">{pesos(c.monto)}</span>
                  <span className={c.pagada ? "text-green-800" : vencida ? "font-semibold text-red-700" : ""}>
                    {c.pagada ? `Pagada (pago del ${f(c.pagoFecha!)})` : vencida ? "Vencida sin pago" : "A pagar"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p>No hay cupones cargados: subí los cupones del seguro en Documentación para saber cuándo vence cada cuota.</p>
      )}

      <div>
        <p className="font-semibold">Pagos registrados</p>
        {pagos.length === 0 && <p>Ninguno todavía.</p>}
        <ul className="mt-1 space-y-0.5">
          {pagos.map((p, i) => (
            <li key={p.documentoId ?? `viejo-${i}`} className="flex flex-wrap items-center gap-x-2">
              <span className="w-20">{f(p.fecha)}</span>
              <span className="w-24">{pesos(p.monto)}</span>
              <span>{p.comprobante ? "con comprobante" : "declarado a mano"}</span>
              {!p.comprobante && (
                <button type="button" disabled={ocupado} onClick={() => quitarPago(p)} className="underline opacity-80 hover:opacity-100">
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      {form ? (
        <form onSubmit={registrarPago} className="flex flex-wrap items-center gap-2">
          <label htmlFor={`pago-fecha-${vehiculoId}`}>Pagué el</label>
          <input
            id={`pago-fecha-${vehiculoId}`}
            type="date"
            value={fecha}
            max={hoy}
            onChange={(e) => setFecha(e.target.value)}
            required
            className="rounded-lg border border-current/20 bg-white/80 px-2 py-1 text-navy"
          />
          <label htmlFor={`pago-monto-${vehiculoId}`}>Monto</label>
          <input
            id={`pago-monto-${vehiculoId}`}
            inputMode="decimal"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            placeholder="opcional"
            className="w-28 rounded-lg border border-current/20 bg-white/80 px-2 py-1 text-navy"
          />
          <button type="submit" disabled={ocupado} className="rounded-lg bg-navy px-2.5 py-1 font-semibold text-white disabled:opacity-60">
            {ocupado ? "Guardando…" : "Registrar pago"}
          </button>
          <button type="button" onClick={() => setForm(false)} className="opacity-70 hover:opacity-100">
            Cancelar
          </button>
          <span className="w-full opacity-80">
            El pago cancela la cuota más vieja sin pagar. Con monto, cancela todas las cuotas que alcance a cubrir.
          </span>
        </form>
      ) : (
        <button type="button" onClick={() => setForm(true)} className="font-semibold underline underline-offset-2">
          Registrar un pago sin comprobante
        </button>
      )}

      {docs.length > 0 && (
        <details>
          <summary className="cursor-pointer opacity-80 hover:opacity-100">¿Algún documento del seguro quedó mal clasificado?</summary>
          <ul className="mt-1 space-y-1">
            {docs.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{d.nombre}</span>
                <select
                  aria-label={`Qué es ${d.nombre}`}
                  value={d.tipo}
                  disabled={ocupado}
                  onChange={(e) => pedir(`/api/documentos/${d.id}`, { method: "PATCH", body: JSON.stringify({ tipo: e.target.value }) })}
                  className="rounded-lg border border-current/20 bg-white/80 px-1.5 py-0.5 text-navy"
                >
                  {CLASES.map((c) => <option key={c.tipo} value={c.tipo}>{c.label}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p className="text-red-700" role="alert">{error}</p>}
    </div>
  );
}
