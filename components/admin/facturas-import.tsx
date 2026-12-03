"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RecibidaConPropuestas } from "@/lib/facturas-recibidas";
import { Check, RefreshCw, Upload } from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { FormMessage, Input } from "@/components/ui/form";
import { EmptyState, LoadingState } from "@/components/ui/empty-state";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls, tdCls } from "@/components/ui/table-shell";
import { cn } from "@/lib/utils";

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
    <div className="space-y-5">
      {/* Emitidas desde ARCA */}
      <Panel>
        <h2 className="font-heading text-base font-semibold text-navy">Facturas emitidas · sincronizar con ARCA</h2>
        <p className="mt-1 text-sm text-acero">
          Trae las Facturas A y B del punto de venta configurado que estén en ARCA y falten acá. Solo consulta, no emite nada.
        </p>
        <ActionButton variant="dark" size="md" onClick={sincronizar} disabled={sync.cargando} className="mt-3 w-full sm:w-auto">
          <RefreshCw aria-hidden className={sync.cargando ? "animate-spin" : undefined} />
          {sync.cargando ? "Consultando ARCA…" : "Sincronizar emitidas"}
        </ActionButton>
        {sync.error && <FormMessage className="mt-3">{sync.error}</FormMessage>}
        {sync.res && (
          <div className="mt-3 space-y-2 rounded-lg border border-navy/8 bg-blanco p-3 text-sm text-navy">
            <p className="text-xs text-acero">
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
      </Panel>

      {/* Recibidas desde CSV */}
      <Panel>
        <h2 className="font-heading text-base font-semibold text-navy">Facturas recibidas · Mis Comprobantes</h2>
        <p className="mt-1 text-sm text-acero">
          En ARCA: Mis Comprobantes → Recibidos → elegí el período → Exportar CSV. Subí el .csv o el .zip tal cual (máx. 2 MB).
          Los comprobantes que ya estaban no se duplican.
        </p>
        <form onSubmit={subir} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <Input ref={fileRef} type="file" accept=".csv,.zip,text/csv,application/zip" required aria-label="Archivo CSV o ZIP" />
          </div>
          <ActionButton type="submit" size="md" disabled={subiendo}>
            <Upload aria-hidden />
            {subiendo ? "Importando…" : "Importar"}
          </ActionButton>
        </form>
        {msg && (
          <FormMessage tone={msg.ok ? "success" : "error"} className="mt-3">
            {msg.texto}
            {msg.errores?.length ? (
              <ul className="mt-1 list-disc pl-5 text-xs text-amber-700">
                {msg.errores.slice(0, 10).map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            ) : null}
          </FormMessage>
        )}
      </Panel>

      {/* Conciliación */}
      <section>
        <PanelHeader
          className="items-end"
          title={<span className="font-heading text-base font-semibold normal-case tracking-normal text-navy">Conciliación con gastos</span>}
          description="Sugerencias por CUIT, monto ±1% y fecha ±7 días. Vinculá con un click."
          action={
            <label className="flex cursor-pointer items-center gap-2 text-sm text-acero">
              <input type="checkbox" className="size-4 accent-oro" checked={soloPendientes} onChange={(e) => setSoloPendientes(e.target.checked)} />
              Solo sin conciliar
            </label>
          }
        />
        {recibidas === null ? (
          <LoadingState rows={4} />
        ) : lista.length === 0 ? (
          <EmptyState title={`No hay facturas recibidas ${soloPendientes ? "sin conciliar" : ""}.`} />
        ) : (
          <TableShell>
            <table className={tableCls}>
              <TableHead
                headers={[
                  "Fecha",
                  "Comprobante",
                  "Proveedor",
                  { label: "Total", className: "text-right" },
                  "Gasto",
                ]}
              />
              <tbody className={tbodyCls}>
                {lista.map((f) => (
                  <tr key={f.id} className={rowCls(false, "align-top")}>
                    <td className={cn(tdCls, "align-top whitespace-nowrap text-xs text-acero")}>{fechaCorta(f.fecha)}</td>
                    <td className={cn(tdCls, "align-top whitespace-nowrap font-mono text-xs text-navy")}>
                      {f.tipo} {f.puntoVenta}-{f.numero}
                    </td>
                    <td className={cn(tdCls, "align-top text-navy")}>
                      {f.razonSocial}
                      <div className="font-mono text-xs text-acero">{f.cuit}</div>
                    </td>
                    <td className={cn(tdCls, "align-top whitespace-nowrap text-right tabular-nums")}>{pesos(f.total)}</td>
                    <td className={cn(tdCls, "min-w-64 align-top")}>
                      {f.gasto ? (
                        <div className="flex items-start gap-2">
                          <span className="flex items-start gap-1 text-green-700">
                            <Check className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                            {f.gasto.descripcion} · {pesos(f.gasto.monto)} · {fechaCorta(f.gasto.fecha)}
                          </span>
                          <ActionButton variant="danger" disabled={vinculando === f.id} onClick={() => vincular(f.id, null)}>
                            Desvincular
                          </ActionButton>
                        </div>
                      ) : f.propuestas.length === 0 ? (
                        <span className="text-xs text-gray-400">Sin sugerencias</span>
                      ) : (
                        <ul className="space-y-2">
                          {f.propuestas.map((p) => (
                            <li key={p.gastoId} className="flex items-start gap-2">
                              <ActionButton disabled={vinculando === f.id} onClick={() => vincular(f.id, p.gastoId)}>
                                Vincular
                              </ActionButton>
                              <span className="text-xs text-navy">
                                {p.descripcion} · {pesos(p.monto)} · {fechaCorta(p.fecha)}
                                <span className="block text-acero">{p.motivo}</span>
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
          </TableShell>
        )}
      </section>
    </div>
  );
}
