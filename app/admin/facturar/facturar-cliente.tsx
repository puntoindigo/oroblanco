"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Copy, Download, FileText, Loader2, MessageCircle, Paperclip, X } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { ActionButton } from "@/components/ui/action";
import { EmptyState } from "@/components/ui/empty-state";
import { ESTADO_VIAJE_COLORS, ESTADO_VIAJE_LABELS } from "@/lib/constants";
import {
  avisoMismoImporte, csvPlanilla, cuitConGuiones, viajesMismoImporte, fechaDia, nombrePlanilla, pesos, sumar, textoPedido,
  type FilaFacturar, type GrupoCliente,
} from "@/lib/facturar-calculo";
import type { BorradorFactura } from "@/lib/facturar-arca";
import { formatNumeroViaje } from "@/lib/viaje-numero";
import type { FleteDescripcion } from "@/lib/flete-descripcion";

export type FacturaAdjunta = {
  id: string;
  comprobante: string;
  fecha: string;
  razonSocial: string;
  total: number;
  viajes: number;
  /** Números de los viajes que cubre ("V-0012"), para distinguir facturas iguales (mismo cliente e importe). */
  numerosViajes: string[];
  tieneArchivo: boolean;
};

type Totales = { neto: number; iva: number; total: number };

/** Lo que se está adjuntando: grupo, viajes cubiertos, archivo y el borrador editable. */
type Adjunto = {
  grupo: GrupoCliente;
  filas: FilaFacturar[];
  archivo: File;
  estado: "leyendo" | "confirmar" | "guardando";
  borrador: Record<keyof BorradorFactura, string>;
  avisos: string[];
  error: string | null;
};

// Mismo que TIPOS_MANUALES de lib/facturar-arca.ts (no se importa: ese módulo es solo servidor). Sin notas de crédito.
const TIPOS = ["FAC A", "FAC B", "FAC C", "FAC M", "NDB A", "NDB B", "FCE A", "FCE B"];

function hoyAR(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
}

function esperadoDe(g: GrupoCliente, filas: FilaFacturar[]): BorradorFactura {
  const t = sumar(filas);
  return {
    tipo: g.tipoSugerido, puntoVenta: "", numero: "", fecha: hoyAR(), cuit: g.cuit ?? "", razonSocial: g.razonSocial,
    montoNeto: t.neto, iva: t.iva, total: t.total,
  };
}

function aTexto(b: BorradorFactura): Record<keyof BorradorFactura, string> {
  return {
    tipo: b.tipo, puntoVenta: b.puntoVenta, numero: b.numero, fecha: b.fecha, cuit: b.cuit, razonSocial: b.razonSocial,
    montoNeto: b.montoNeto.toFixed(2), iva: b.iva.toFixed(2), total: b.total.toFixed(2),
  };
}

export function FacturarCliente({
  grupos,
  totales,
  adjuntas,
  todos,
}: {
  grupos: GrupoCliente[];
  totales: Totales;
  adjuntas: FacturaAdjunta[];
  todos: boolean;
}) {
  const router = useRouter();
  // Viajes destildados (por defecto van todos los del cliente).
  const [fuera, setFuera] = useState<Set<string>>(() => new Set());
  const [copiado, setCopiado] = useState<string | null>(null);
  const [adjunto, setAdjunto] = useState<Adjunto | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendiente = useRef<{ grupo: GrupoCliente; filas: FilaFacturar[] } | null>(null);

  const elegidas = (g: GrupoCliente) => g.viajes.filter((v) => !fuera.has(v.id));
  const alternar = (id: string) =>
    setFuera((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const alternarTodos = (g: GrupoCliente) =>
    setFuera((s) => {
      const n = new Set(s);
      const todosElegidos = g.viajes.every((v) => !s.has(v.id));
      for (const v of g.viajes) {
        if (todosElegidos) n.add(v.id);
        else n.delete(v.id);
      }
      return n;
    });

  async function copiar(g: GrupoCliente) {
    const filas = elegidas(g);
    if (!filas.length) return;
    try {
      await navigator.clipboard.writeText(textoPedido(g, filas));
      setCopiado(g.clave);
      setTimeout(() => setCopiado((c) => (c === g.clave ? null : c)), 2000);
    } catch {
      setMensaje("No se pudo copiar: probá con el botón de WhatsApp.");
    }
  }

  function planilla(g: GrupoCliente) {
    const filas = elegidas(g);
    if (!filas.length) return;
    const blob = new Blob([csvPlanilla(g, filas)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nombrePlanilla(g);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function elegirArchivo(g: GrupoCliente, filas: FilaFacturar[]) {
    if (!filas.length) return;
    pendiente.current = { grupo: g, filas };
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.click();
    }
  }

  async function archivoElegido(file: File | undefined) {
    const p = pendiente.current;
    if (!file || !p) return;
    const esperado = esperadoDe(p.grupo, p.filas);
    setMensaje(null);
    setAdjunto({ ...p, archivo: file, estado: "leyendo", borrador: aTexto(esperado), avisos: [], error: null });
    const fd = new FormData();
    fd.set("archivo", file);
    fd.set("esperado", JSON.stringify(esperado));
    try {
      const res = await fetch("/api/facturar/leer", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as {
        borrador?: BorradorFactura;
        avisos?: string[];
        error?: string;
        flete?: FleteDescripcion | null;
      };
      if (!res.ok || !data.borrador) {
        setAdjunto((a) => a && { ...a, estado: "confirmar", error: data.error ?? "No se pudo leer el archivo" });
        return;
      }
      const avisos = [...(data.avisos ?? [])];
      // "Flete a/desde/local" en la factura: el origen (provincia) tiene que ser el de los viajes elegidos.
      const provFactura = data.flete?.provinciaOrigen;
      if (provFactura && p.filas.some((f) => f.provinciaOrigen && f.provinciaOrigen !== provFactura)) {
        avisos.push(`El origen de la factura (${provFactura}) no coincide con el de algún viaje elegido.`);
      }
      setAdjunto((a) => a && { ...a, estado: "confirmar", borrador: aTexto(data.borrador!), avisos });
    } catch {
      setAdjunto((a) => a && { ...a, estado: "confirmar", error: "Sin conexión: completá los datos a mano." });
    }
  }

  async function guardar() {
    if (!adjunto) return;
    setAdjunto({ ...adjunto, estado: "guardando", error: null });
    const fd = new FormData();
    fd.set("datos", JSON.stringify(adjunto.borrador));
    fd.set("viajeIds", JSON.stringify(adjunto.filas.map((f) => f.id)));
    fd.set("archivo", adjunto.archivo);
    try {
      const res = await fetch("/api/facturar", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { error?: string; yaExistia?: boolean; viajes?: number; estado?: string };
      if (!res.ok) {
        setAdjunto((a) => a && { ...a, estado: "confirmar", error: data.error ?? "No se pudo guardar" });
        return;
      }
      const b = adjunto.borrador;
      setMensaje(
        `${b.tipo} ${b.puntoVenta}-${b.numero} ${data.yaExistia ? "ya estaba cargada: la vinculé" : "guardada"} · ${data.viajes} viaje${data.viajes !== 1 ? "s" : ""} pasaron a ${data.estado === "COBRADO" ? "Cobrado" : "Facturado"}.`
      );
      setAdjunto(null);
      router.refresh();
    } catch {
      setAdjunto((a) => a && { ...a, estado: "confirmar", error: "Sin conexión: probá de nuevo." });
    }
  }

  return (
    <div className="space-y-4">
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,image/jpeg,image/png"
        className="hidden"
        onChange={(e) => archivoElegido(e.target.files?.[0])}
      />

      {mensaje && (
        <div role="status" className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="flex-1">{mensaje}</span>
          <button type="button" onClick={() => setMensaje(null)} aria-label="Cerrar" className="text-green-700">
            <X className="size-4" />
          </button>
        </div>
      )}

      {grupos.length === 0 ? (
        <EmptyState
          title="Nada por facturar"
          description={todos ? "No hay viajes sin factura." : "Cuando un viaje tenga el EIR recibido, aparece acá."}
        />
      ) : (
        <Panel className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-acero">Total por facturar</span>
          <span className="text-right">
            <span className="block font-heading text-xl font-bold text-navy">{pesos(totales.total)}</span>
            <span className="block text-xs text-acero">
              neto {pesos(totales.neto)} + IVA {pesos(totales.iva)}
            </span>
          </span>
        </Panel>
      )}

      {grupos.map((g) => {
        const filas = elegidas(g);
        const t = sumar(filas);
        const todosElegidos = filas.length === g.viajes.length;
        const sinPrecio = filas.some((f) => f.sinPrecio);
        const mismoImporte = avisoMismoImporte(viajesMismoImporte(filas));
        return (
          <Panel key={g.clave} padded={false}>
            <div className="flex items-start justify-between gap-3 border-b border-navy/8 px-4 py-3">
              <div className="min-w-0">
                <h2 className="truncate font-semibold text-navy">{g.razonSocial}</h2>
                <p className="text-xs text-acero">
                  {g.cuit ? `CUIT ${cuitConGuiones(g.cuit)}` : <span className="text-amber-700">Sin CUIT cargado</span>} · {g.tipoSugerido.replace("FAC", "Factura")}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-semibold text-navy">{pesos(t.total)}</div>
                <div className="text-[11px] text-acero">
                  {filas.length}/{g.viajes.length} viaje{g.viajes.length !== 1 ? "s" : ""}
                </div>
              </div>
            </div>

            <ul className="divide-y divide-navy/6">
              {g.viajes.length > 1 && (
                <li className="px-4 py-1.5">
                  <label className="inline-flex items-center gap-2 text-xs text-acero">
                    <input type="checkbox" className="size-4 accent-navy" checked={todosElegidos} onChange={() => alternarTodos(g)} />
                    Todos
                  </label>
                </li>
              )}
              {g.viajes.map((v) => (
                <li key={v.id} className="flex items-start gap-3 px-4 py-2.5">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 shrink-0 accent-navy"
                    checked={!fuera.has(v.id)}
                    onChange={() => alternar(v.id)}
                    aria-label={`Incluir viaje ${formatNumeroViaje(v.numero)} del ${fechaDia(v.fecha)}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className="font-mono text-xs font-semibold text-navy-light">{formatNumeroViaje(v.numero)}</span>
                      <span className="font-medium text-navy">{fechaDia(v.fecha)}</span>
                      <a href={`/admin/viajes/${v.id}`} className="truncate text-navy-light hover:underline">
                        {v.provinciaOrigen || v.origen} → {v.destino}
                      </a>
                      {v.estado !== "EIR_RECIBIDO" && (
                        <Pill className={ESTADO_VIAJE_COLORS[v.estado]}>{ESTADO_VIAJE_LABELS[v.estado] ?? v.estado}</Pill>
                      )}
                    </div>
                    <div className="text-xs text-acero">
                      {v.sinPrecio ? (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <AlertTriangle className="size-3.5" aria-hidden /> Sin precio cargado
                        </span>
                      ) : (
                        <>
                          {pesos(v.neto)} + IVA {pesos(v.iva)} = <span className="font-medium text-navy">{pesos(v.total)}</span>
                        </>
                      )}
                      {v.contenedor && <span> · {v.contenedor}</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => elegirArchivo(g, [v])}
                    className="shrink-0 rounded-md p-1.5 text-acero hover:bg-navy/5 hover:text-navy"
                    title="Adjuntar factura de este viaje"
                    aria-label="Adjuntar factura de este viaje"
                  >
                    <Paperclip className="size-4" />
                  </button>
                </li>
              ))}
            </ul>

            {mismoImporte && <p className="px-4 pb-1 text-xs text-acero">{mismoImporte}</p>}
            {sinPrecio && (
              <p className="px-4 pb-1 text-xs text-amber-700">Hay viajes sin precio: completalo en el viaje o avisale el importe a la contadora.</p>
            )}

            <div className="grid grid-cols-2 gap-2 border-t border-navy/8 px-4 py-3 sm:flex sm:flex-wrap">
              <ActionButton variant="secondary" size="md" onClick={() => copiar(g)} disabled={!filas.length}>
                {copiado === g.clave ? <Check className="text-green-600" /> : <Copy />}
                {copiado === g.clave ? "Copiado" : "Copiar pedido"}
              </ActionButton>
              <a
                href={filas.length ? `https://wa.me/?text=${encodeURIComponent(textoPedido(g, filas))}` : undefined}
                target="_blank"
                rel="noopener noreferrer"
                aria-disabled={!filas.length}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-navy/12 bg-white px-4 text-sm text-navy-light hover:bg-blanco aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:size-4"
              >
                <MessageCircle /> WhatsApp
              </a>
              <ActionButton variant="secondary" size="md" onClick={() => planilla(g)} disabled={!filas.length}>
                <Download /> Planilla
              </ActionButton>
              <ActionButton variant="primary" size="md" onClick={() => elegirArchivo(g, filas)} disabled={!filas.length}>
                <Paperclip /> Adjuntar factura
              </ActionButton>
            </div>
          </Panel>
        );
      })}

      {adjuntas.length > 0 && (
        <section className="pt-2">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-acero">Últimas adjuntadas</h2>
          <ul className="divide-y divide-navy/6 rounded-xl border border-navy/8 bg-white text-sm">
            {adjuntas.map((f) => (
              <li key={f.id} className="flex items-center gap-3 px-4 py-2">
                <FileText className="size-4 shrink-0 text-acero" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-navy">{f.comprobante} · {f.razonSocial}</div>
                  <div className="text-xs text-acero">
                    {fechaDia(f.fecha)} · {pesos(f.total)} ·{" "}
                    {f.numerosViajes.length ? <span className="font-mono">{f.numerosViajes.join(", ")}</span> : `${f.viajes} viaje${f.viajes !== 1 ? "s" : ""}`}
                  </div>
                </div>
                {f.tieneArchivo && (
                  <a href={`/api/facturar/${f.id}/archivo`} target="_blank" rel="noopener noreferrer" className="text-xs text-navy-light underline">
                    Ver
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {adjunto && <Confirmacion adjunto={adjunto} setAdjunto={setAdjunto} onGuardar={guardar} />}
    </div>
  );
}

const CAMPO = "h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm text-navy focus:border-oro focus:outline-none focus:ring-2 focus:ring-oro/40";

function Confirmacion({
  adjunto,
  setAdjunto,
  onGuardar,
}: {
  adjunto: Adjunto;
  setAdjunto: React.Dispatch<React.SetStateAction<Adjunto | null>>;
  onGuardar: () => void;
}) {
  const b = adjunto.borrador;
  const ocupado = adjunto.estado !== "confirmar";
  const set = (k: keyof BorradorFactura, v: string) => setAdjunto((a) => a && { ...a, borrador: { ...a.borrador, [k]: v } });
  const campo = (k: keyof BorradorFactura, label: string, props: React.ComponentProps<"input"> = {}) => (
    <label className="block">
      <span className="mb-1 block text-xs text-acero">{label}</span>
      <input className={CAMPO} value={b[k]} onChange={(e) => set(k, e.target.value)} disabled={ocupado} {...props} />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="confirmar-factura">
      <div className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:max-w-lg sm:rounded-2xl sm:p-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="confirmar-factura" className="font-semibold text-navy">Confirmá la factura</h2>
            <p className="truncate text-xs text-acero">
              {adjunto.archivo.name} · {adjunto.filas.length} viaje{adjunto.filas.length !== 1 ? "s" : ""} de {adjunto.grupo.razonSocial}
            </p>
          </div>
          <button type="button" onClick={() => setAdjunto(null)} disabled={adjunto.estado === "guardando"} aria-label="Cancelar" className="rounded-md p-1 text-acero hover:bg-navy/5">
            <X className="size-5" />
          </button>
        </div>

        {adjunto.estado === "leyendo" ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-acero">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Leyendo la factura…
          </div>
        ) : (
          <>
            {(adjunto.avisos.length > 0 || adjunto.error) && (
              <ul className="mb-3 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {adjunto.error && <li className="font-medium text-red-700">{adjunto.error}</li>}
                {adjunto.avisos.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs text-acero">Tipo</span>
                <select className={CAMPO} value={b.tipo} onChange={(e) => set("tipo", e.target.value)} disabled={ocupado}>
                  {(TIPOS.includes(b.tipo) ? TIPOS : [b.tipo, ...TIPOS]).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
              {campo("fecha", "Fecha", { type: "date" })}
              {campo("puntoVenta", "Punto de venta", { inputMode: "numeric", placeholder: "Punto de venta" })}
              {campo("numero", "Número", { inputMode: "numeric", placeholder: "Número de factura" })}
              <div className="col-span-2">{campo("razonSocial", "Cliente")}</div>
              <div className="col-span-2">{campo("cuit", "CUIT cliente", { inputMode: "numeric" })}</div>
              {campo("montoNeto", "Neto", { inputMode: "decimal" })}
              {campo("iva", "IVA", { inputMode: "decimal" })}
              <div className="col-span-2">{campo("total", "Total", { inputMode: "decimal" })}</div>
            </div>
            <ul className="mt-3 space-y-0.5 text-xs text-acero">
              {adjunto.filas.map((f) => (
                <li key={f.id}>
                  <span className="font-mono">{formatNumeroViaje(f.numero)}</span> · {fechaDia(f.fecha)} · {f.provinciaOrigen || f.origen} → {f.destino} · {pesos(f.total)}
                </li>
              ))}
            </ul>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <ActionButton variant="secondary" size="md" onClick={() => setAdjunto(null)} disabled={adjunto.estado === "guardando"}>
                Cancelar
              </ActionButton>
              <ActionButton variant="primary" size="md" onClick={onGuardar} disabled={ocupado}>
                {adjunto.estado === "guardando" ? <Loader2 className="animate-spin" /> : <Check />}
                Guardar
              </ActionButton>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
