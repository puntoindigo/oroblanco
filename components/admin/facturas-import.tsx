"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RecibidaConPropuestas } from "@/lib/facturas-recibidas";

const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { timeZone: "UTC" });

type ResultadoSync = {
  ambiente: string;
  puntoVenta: number;
  tipos: { tipo: string; ultimoArca: number; ultimoBase: number; creados: number; actualizados: number; inexistentes: number; conflictos: string[]; errores: string[]; pendientes: number }[];
};

export default function FacturasImport() {
  const [recibidas, setRecibidas] = useState<RecibidaConPropuestas[] | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string; errores?: string[] } | null>(null);
  const [vinculando, setVinculando] = useState<string | null>(null);
  const [soloPendientes, setSoloPendientes] = useState(true);
  const [sync, setSync] = useState<{ cargando: boolean; res?: ResultadoSync; error?: string }>({ cargando: false });
  const fileRef = useRef<HTMLInputElement>(null);

  const cargar = useCallback(async () => {
    const r = await fetch("/api/facturas/importar").then((x) => x.json()).catch(() => null);
    setRecibidas(Array.isArray(r?.recibidas) ? r.recibidas : []);
  }, []);

  useEffect(() => {
    let vivo = true;
    fetch("/api/facturas/importar")
      .then((x) => x.json())
      .then((r) => vivo && setRecibidas(Array.isArray(r?.recibidas) ? r.recibidas : []))
      .catch(() => vivo && setRecibidas([]));
    return () => {
      vivo = false;
    };
  }, []);

  async function subir(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setMsg({ ok: false, texto: "El archivo supera 2 MB." });
      return;
    }
    setSubiendo(true);
    setMsg(null);
    const fd = new FormData();
    fd.append("archivo", file);
    try {
      const res = await fetch("/api/facturas/importar", { method: "POST", body: fd });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "Error al importar");
      setMsg({
        ok: true,
        texto: `${d.leidas} comprobantes leídos · ${d.creadas} nuevos · ${d.existentes} ya estaban${d.totalErrores ? ` · ${d.totalErrores} filas con error` : ""}`,
        errores: d.errores,
      });
      if (fileRef.current) fileRef.current.value = "";
      await cargar();
    } catch (err) {
      setMsg({ ok: false, texto: err instanceof Error ? err.message : "Error al importar" });
    } finally {
      setSubiendo(false);
    }
  }

  async function vincular(facturaId: string, gastoId: string | null) {
    setVinculando(facturaId);
    try {
      const res = await fetch("/api/facturas/importar", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facturaId, gastoId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "No se pudo vincular");
      await cargar();
    } catch (err) {
      setMsg({ ok: false, texto: err instanceof Error ? err.message : "No se pudo vincular" });
    } finally {
      setVinculando(null);
    }
  }

  async function sincronizar() {
    setSync({ cargando: true });
    try {
      const res = await fetch("/api/arca/sincronizar", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "No se pudo sincronizar");
      setSync({ cargando: false, res: d });
    } catch (err) {
      setSync({ cargando: false, error: err instanceof Error ? err.message : "No se pudo sincronizar" });
    }
  }

  const lista = (recibidas ?? []).filter((f) => !soloPendientes || !f.gasto);

  return (
    <div className="space-y-6">
      {/* Emitidas desde ARCA */}
      <section className="bg-white rounded-xl border border-gray-100 p-5">
        <h2 className="font-semibold text-[#0F1A2E]">Facturas emitidas · sincronizar con ARCA</h2>
        <p className="text-sm text-[#4A5568] mt-1">
          Trae las Facturas A y B del punto de venta configurado que estén en ARCA y falten acá. Solo consulta, no emite nada.
        </p>
        <button
          type="button"
          onClick={sincronizar}
          disabled={sync.cargando}
          className="mt-3 bg-[#0F1A2E] text-white text-sm font-semibold px-4 py-2 rounded hover:bg-[#1E3A5F] disabled:opacity-60"
        >
          {sync.cargando ? "Consultando ARCA…" : "Sincronizar emitidas"}
        </button>
        {sync.error && <p className="mt-3 text-sm text-red-600">{sync.error}</p>}
        {sync.res && (
          <div className="mt-3 text-sm text-[#0F1A2E] space-y-1">
            <p className="text-xs text-[#4A5568]">
              Ambiente {sync.res.ambiente} · PV {sync.res.puntoVenta}
            </p>
            {sync.res.tipos.map((t) => (
              <div key={t.tipo}>
                <b>{t.tipo}</b>: último en ARCA {t.ultimoArca}, en base {t.ultimoBase} · {t.creados} nuevas · {t.actualizados} actualizadas
                {t.inexistentes ? ` · ${t.inexistentes} inexistentes` : ""}
                {t.pendientes ? ` · faltan ${t.pendientes} (volvé a sincronizar)` : ""}
                {[...t.conflictos, ...t.errores].slice(0, 5).map((m, i) => (
                  <p key={i} className="text-xs text-amber-700">{m}</p>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recibidas desde CSV */}
      <section className="bg-white rounded-xl border border-gray-100 p-5">
        <h2 className="font-semibold text-[#0F1A2E]">Facturas recibidas · Mis Comprobantes</h2>
        <p className="text-sm text-[#4A5568] mt-1">
          En ARCA: Mis Comprobantes → Recibidos → elegí el período → Exportar CSV. Subí el .csv o el .zip tal cual (máx. 2 MB).
          Los comprobantes que ya estaban no se duplican.
        </p>
        <form onSubmit={subir} className="mt-3 flex flex-col sm:flex-row gap-3 sm:items-center">
          <input ref={fileRef} type="file" accept=".csv,.zip,text/csv,application/zip" required className="text-sm" />
          <button
            type="submit"
            disabled={subiendo}
            className="bg-[#C9A84C] text-[#0F1A2E] font-bold px-5 py-2 rounded text-sm hover:bg-[#E8C96A] disabled:opacity-60"
          >
            {subiendo ? "Importando…" : "Importar"}
          </button>
        </form>
        {msg && (
          <div className={`mt-3 text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>
            {msg.texto}
            {msg.errores?.length ? (
              <ul className="mt-1 text-xs text-amber-700 list-disc pl-5">
                {msg.errores.slice(0, 10).map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            ) : null}
          </div>
        )}
      </section>

      {/* Conciliación */}
      <section className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-[#0F1A2E]">Conciliación con gastos</h2>
            <p className="text-sm text-[#4A5568]">Sugerencias por CUIT, monto ±1% y fecha ±7 días. Vinculá con un click.</p>
          </div>
          <label className="text-sm text-[#4A5568] flex items-center gap-2">
            <input type="checkbox" checked={soloPendientes} onChange={(e) => setSoloPendientes(e.target.checked)} />
            Solo sin conciliar
          </label>
        </div>
        {recibidas === null ? (
          <p className="px-5 pb-5 text-sm text-[#4A5568]">Cargando…</p>
        ) : lista.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-[#4A5568]">No hay facturas recibidas {soloPendientes ? "sin conciliar" : ""}.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wider text-[#4A5568]">
              <tr>
                <th className="px-4 py-2">Fecha</th>
                <th className="px-4 py-2">Comprobante</th>
                <th className="px-4 py-2">Proveedor</th>
                <th className="px-4 py-2 text-right">Total</th>
                <th className="px-4 py-2">Gasto</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((f) => (
                <tr key={f.id} className="border-t border-gray-100 align-top">
                  <td className="px-4 py-3 whitespace-nowrap">{fechaCorta(f.fecha)}</td>
                  <td className="px-4 py-3 whitespace-nowrap font-mono text-xs">
                    {f.tipo} {f.puntoVenta}-{f.numero}
                  </td>
                  <td className="px-4 py-3">
                    {f.razonSocial}
                    <div className="text-xs text-[#4A5568] font-mono">{f.cuit}</div>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">{pesos(f.total)}</td>
                  <td className="px-4 py-3">
                    {f.gasto ? (
                      <div className="flex items-start gap-2">
                        <span className="text-green-700">
                          ✓ {f.gasto.descripcion} · {pesos(f.gasto.monto)} · {fechaCorta(f.gasto.fecha)}
                        </span>
                        <button
                          type="button"
                          disabled={vinculando === f.id}
                          onClick={() => vincular(f.id, null)}
                          className="text-xs text-red-600 hover:underline disabled:opacity-50"
                        >
                          Desvincular
                        </button>
                      </div>
                    ) : f.propuestas.length === 0 ? (
                      <span className="text-xs text-gray-400">Sin sugerencias</span>
                    ) : (
                      <ul className="space-y-1.5">
                        {f.propuestas.map((p) => (
                          <li key={p.gastoId} className="flex items-start gap-2">
                            <button
                              type="button"
                              disabled={vinculando === f.id}
                              onClick={() => vincular(f.id, p.gastoId)}
                              className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-2 py-1 rounded hover:bg-[#E8C96A] disabled:opacity-50 whitespace-nowrap"
                            >
                              Vincular
                            </button>
                            <span className="text-xs">
                              {p.descripcion} · {pesos(p.monto)} · {fechaCorta(p.fecha)}
                              <span className="block text-[#4A5568]">{p.motivo}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
