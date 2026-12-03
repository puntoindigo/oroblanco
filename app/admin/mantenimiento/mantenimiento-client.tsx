"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Truck } from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ActionButton, actionClass } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls, tdCls } from "@/components/ui/table-shell";
import {
  ESTADO_PROXIMO_LABEL,
  ESTADO_PROXIMO_TONE,
  TIPOS_MANTENIMIENTO,
  textoProximo,
  type EstadoProximo,
  type TipoMantenimiento,
} from "@/lib/mantenimiento-calculo";

export type MantenimientoItem = {
  id: string;
  fecha: string;
  tipo: string;
  km: number | null;
  costo: number | null;
  proveedor: string | null;
  notas: string | null;
  proximoKm: number | null;
  proximaFecha: string | null;
  gastoId: string | null;
};

export type VehiculoFlota = {
  id: string;
  patente: string;
  marca: string;
  modelo: string;
  kmActual: number | null;
  estado: EstadoProximo;
  mantenimientos: MantenimientoItem[];
  pendientes: {
    id: string;
    tipo: string;
    proximoKm: number | null;
    proximaFecha: string | null;
    estado: EstadoProximo;
    dias: number | null;
    kmRestantes: number | null;
  }[];
};

type Form = {
  vehiculoId: string;
  fecha: string;
  tipo: TipoMantenimiento;
  km: string;
  costo: string;
  proveedor: string;
  notas: string;
  proximoKm: string;
  proximaFecha: string;
  registrarGasto: boolean;
};

const hoy = () => {
  const ar = new Date(Date.now() - 3 * 3600_000);
  return ar.toISOString().slice(0, 10);
};
const fechaCorta = (s: string | null) => (s ? new Date(s).toLocaleDateString("es-AR", { timeZone: "UTC" }) : "—");
const tipoLabel = (t: string) => TIPOS_MANTENIMIENTO[t as TipoMantenimiento] ?? t;

const SEMAFORO: Record<EstadoProximo, string> = {
  vencido: "bg-red-500",
  proximo: "bg-yellow-400",
  ok: "bg-green-500",
  sin_dato: "bg-gray-300",
};

function formVacio(vehiculoId = ""): Form {
  return {
    vehiculoId,
    fecha: hoy(),
    tipo: "service",
    km: "",
    costo: "",
    proveedor: "",
    notas: "",
    proximoKm: "",
    proximaFecha: "",
    registrarGasto: false,
  };
}

export default function MantenimientoClient({ flota }: { flota: VehiculoFlota[] }) {
  const router = useRouter();
  const [filtro, setFiltro] = useState("");
  const [form, setForm] = useState<Form>(() => formVacio(flota[0]?.id ?? ""));
  const [editando, setEditando] = useState<{ id: string; tieneGasto: boolean } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [kmEdit, setKmEdit] = useState<Record<string, string>>({});

  const visibles = useMemo(() => (filtro ? flota.filter((v) => v.id === filtro) : flota), [flota, filtro]);

  function set<K extends keyof Form>(k: K, v: Form[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function editar(v: VehiculoFlota, m: MantenimientoItem) {
    setEditando({ id: m.id, tieneGasto: !!m.gastoId });
    setError("");
    setForm({
      vehiculoId: v.id,
      fecha: m.fecha.slice(0, 10),
      tipo: (m.tipo in TIPOS_MANTENIMIENTO ? m.tipo : "otro") as TipoMantenimiento,
      km: m.km?.toString() ?? "",
      costo: m.costo?.toString() ?? "",
      proveedor: m.proveedor ?? "",
      notas: m.notas ?? "",
      proximoKm: m.proximoKm?.toString() ?? "",
      proximaFecha: m.proximaFecha?.slice(0, 10) ?? "",
      registrarGasto: !!m.gastoId,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelar() {
    setEditando(null);
    setError("");
    setForm(formVacio(form.vehiculoId));
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      const res = await fetch(editando ? `/api/mantenimiento/${editando.id}` : "/api/mantenimiento", {
        method: editando ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Error al guardar");
      setEditando(null);
      setForm(formVacio(form.vehiculoId));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setGuardando(false);
    }
  }

  async function borrar(m: MantenimientoItem) {
    if (!confirm(`¿Borrar el registro de ${tipoLabel(m.tipo)} del ${fechaCorta(m.fecha)}?`)) return;
    const borrarGasto = m.gastoId ? confirm("Tiene un gasto vinculado. ¿Borrar también el gasto?") : false;
    const res = await fetch(`/api/mantenimiento/${m.id}${borrarGasto ? "?borrarGasto=1" : ""}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "No se pudo borrar");
      return;
    }
    if (editando?.id === m.id) cancelar();
    router.refresh();
  }

  async function guardarKm(v: VehiculoFlota) {
    const raw = (kmEdit[v.id] ?? "").trim();
    if (raw === "") return;
    const km = Number(raw);
    const res = await fetch("/api/mantenimiento/km", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vehiculoId: v.id, km }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data.error || "No se pudo guardar el km");
      return;
    }
    setKmEdit((k) => {
      const n = { ...k };
      delete n[v.id];
      return n;
    });
    router.refresh();
  }

  return (
    <>
      <Panel className="mb-6">
        <form onSubmit={guardar}>
          <PanelHeader
            title={editando ? "Editar mantenimiento" : "Registrar mantenimiento"}
            action={
              editando && (
                <ActionButton variant="ghost" onClick={cancelar}>
                  Cancelar edición
                </ActionButton>
              )
            }
          />
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
            <Campo label="Camión">
              <select value={form.vehiculoId} onChange={(e) => set("vehiculoId", e.target.value)} required className={iCls}>
                {flota.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.patente} · {v.marca} {v.modelo}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label="Fecha">
              <input type="date" value={form.fecha} onChange={(e) => set("fecha", e.target.value)} required className={iCls} />
            </Campo>
            <Campo label="Tipo">
              <select value={form.tipo} onChange={(e) => set("tipo", e.target.value as TipoMantenimiento)} className={iCls}>
                {Object.entries(TIPOS_MANTENIMIENTO).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label="Km del camión">
              <input type="number" min={0} step={1} value={form.km} onChange={(e) => set("km", e.target.value)} placeholder="Opcional" className={iCls} />
            </Campo>
            <Campo label="Costo (ARS)">
              <input type="number" min={0} step="0.01" value={form.costo} onChange={(e) => set("costo", e.target.value)} placeholder="Opcional" className={iCls} />
            </Campo>
            <Campo label="Proveedor / taller">
              <input value={form.proveedor} maxLength={200} onChange={(e) => set("proveedor", e.target.value)} placeholder="Opcional" className={iCls} />
            </Campo>
            <Campo label="Próximo service (km)">
              <input type="number" min={0} step={1} value={form.proximoKm} onChange={(e) => set("proximoKm", e.target.value)} placeholder="Opcional" className={iCls} />
            </Campo>
            <Campo label="Próximo service (fecha)">
              <input type="date" value={form.proximaFecha} onChange={(e) => set("proximaFecha", e.target.value)} className={iCls} />
            </Campo>
            <Campo label="Notas" className="min-[420px]:col-span-2 lg:col-span-3">
              <input value={form.notas} maxLength={2000} onChange={(e) => set("notas", e.target.value)} placeholder="Qué se hizo, repuestos…" className={iCls} />
            </Campo>
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-navy">
              <input
                type="checkbox"
                checked={form.registrarGasto}
                disabled={editando?.tieneGasto}
                onChange={(e) => set("registrarGasto", e.target.checked)}
                className="size-4 accent-[#C9A84C]"
              />
              {editando?.tieneGasto ? "Gasto vinculado (se actualiza)" : "Registrar también como gasto"}
            </label>
          </div>
          {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
          <button type="submit" disabled={guardando || !form.vehiculoId} className={actionClass("primary", "md", "mt-3 w-full sm:w-auto")}>
            {guardando ? "Guardando…" : editando ? "Guardar cambios" : "Registrar"}
          </button>
        </form>
      </Panel>

      <div className="mb-3 flex items-center gap-2">
        <label className="text-xs font-semibold uppercase tracking-wider text-acero" htmlFor="filtro-camion">
          Camión
        </label>
        <select id="filtro-camion" value={filtro} onChange={(e) => setFiltro(e.target.value)} className={`${iCls} max-w-xs`}>
          <option value="">Todos</option>
          {flota.map((v) => (
            <option key={v.id} value={v.id}>
              {v.patente}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-5">
        {visibles.map((v) => (
          <section key={v.id}>
            <Panel className="mb-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className={`inline-block size-2.5 rounded-full ${SEMAFORO[v.estado]}`} aria-hidden />
                <span className="font-mono text-base font-bold text-navy">{v.patente}</span>
                <span className="text-sm text-acero">
                  {v.marca} {v.modelo}
                </span>
                <Pill tone={ESTADO_PROXIMO_TONE[v.estado]}>{ESTADO_PROXIMO_LABEL[v.estado]}</Pill>
                <span className="ml-auto flex items-center gap-2 text-xs text-acero">
                  Km actual:
                  <input
                    type="number"
                    min={0}
                    step={1}
                    aria-label={`Km actual de ${v.patente}`}
                    value={kmEdit[v.id] ?? v.kmActual?.toString() ?? ""}
                    onChange={(e) => setKmEdit((k) => ({ ...k, [v.id]: e.target.value }))}
                    placeholder="sin cargar"
                    className={`${iCls} h-8 w-32 py-1`}
                  />
                  {kmEdit[v.id] !== undefined && kmEdit[v.id] !== (v.kmActual?.toString() ?? "") && (
                    <ActionButton variant="dark" onClick={() => guardarKm(v)}>
                      Guardar km
                    </ActionButton>
                  )}
                </span>
              </div>
              {v.pendientes.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {v.pendientes.map((p) => (
                    <li key={p.id} className="flex items-center gap-1.5 rounded-lg border border-navy/8 px-2.5 py-1 text-xs">
                      <span className="font-semibold text-navy">{tipoLabel(p.tipo)}</span>
                      <Pill tone={ESTADO_PROXIMO_TONE[p.estado]}>{ESTADO_PROXIMO_LABEL[p.estado]}</Pill>
                      <span className="text-acero">
                        {[p.proximaFecha && fechaCorta(p.proximaFecha), p.proximoKm != null && `${p.proximoKm.toLocaleString("es-AR")} km`]
                          .filter(Boolean)
                          .join(" / ")}
                        {(p.dias != null || p.kmRestantes != null) && ` (${textoProximo(p.dias, p.kmRestantes)})`}
                        {p.proximoKm != null && v.kmActual == null && " (cargá el km actual)"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            {v.mantenimientos.length === 0 ? (
              <EmptyState compact icon={Truck} title="Sin mantenimientos registrados" className="rounded-xl border border-dashed border-navy/15 bg-white" />
            ) : (
              <TableShell>
                <table className={tableCls}>
                  <TableHead headers={["Fecha", "Tipo", "Km", "Costo", "Proveedor", "Próximo", "Notas", ""]} />
                  <tbody className={tbodyCls}>
                    {v.mantenimientos.map((m) => (
                      <tr key={m.id} className={rowCls(editando?.id === m.id)}>
                        <td className={`${tdCls} whitespace-nowrap text-xs text-acero`}>{fechaCorta(m.fecha)}</td>
                        <td className={`${tdCls} text-navy`}>{tipoLabel(m.tipo)}</td>
                        <td className={`${tdCls} whitespace-nowrap text-xs text-acero`}>{m.km != null ? m.km.toLocaleString("es-AR") : "—"}</td>
                        <td className={`${tdCls} whitespace-nowrap font-semibold text-navy`}>
                          {m.costo != null ? `$${m.costo.toLocaleString("es-AR")}` : "—"}
                          {m.gastoId && (
                            <Pill tone="oro" className="ml-1.5">
                              gasto
                            </Pill>
                          )}
                        </td>
                        <td className={`${tdCls} text-xs text-acero`}>{m.proveedor ?? "—"}</td>
                        <td className={`${tdCls} whitespace-nowrap text-xs text-acero`}>
                          {[m.proximaFecha && fechaCorta(m.proximaFecha), m.proximoKm != null && `${m.proximoKm.toLocaleString("es-AR")} km`]
                            .filter(Boolean)
                            .join(" / ") || "—"}
                        </td>
                        <td className={`${tdCls} max-w-xs truncate text-xs text-acero`} title={m.notas ?? undefined}>
                          {m.notas ?? "—"}
                        </td>
                        <td className={`${tdCls} whitespace-nowrap text-right`}>
                          <button onClick={() => editar(v, m)} className="mr-3 text-xs font-semibold text-navy-light hover:underline">
                            Editar
                          </button>
                          <button onClick={() => borrar(m)} className="text-xs text-red-400 hover:text-red-600">
                            Borrar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableShell>
            )}
          </section>
        ))}
      </div>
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
