"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { ActionButton } from "@/components/ui/action";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { CheckField, Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { TableShell, TableHead, rowCls, tableCls, tbodyCls, tdCls } from "@/components/ui/table-shell";
import { TIPOS_CARGA, TIPOS_CONTENEDOR } from "@/lib/constants";

export type TarifaFila = {
  id: string;
  origen: string;
  destino: string;
  tipoContenedor: string | null;
  tipoCarga: string | null;
  precio: number;
  precioConIva: boolean;
  vigenteDesde: string; // AAAA-MM-DD
  vigenteHasta: string; // AAAA-MM-DD o ""
  notas: string | null;
  activo: boolean;
};

type Borrador = Omit<TarifaFila, "id" | "precio" | "tipoContenedor" | "tipoCarga" | "notas"> & {
  id: string | null;
  precio: string;
  tipoContenedor: string;
  tipoCarga: string;
  notas: string;
};

const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const fechaCorta = (s: string) => (s ? s.split("-").reverse().join("/") : "");

function vacio(hoy: string): Borrador {
  return {
    id: null, origen: "", destino: "", tipoContenedor: "", tipoCarga: "", precio: "", precioConIva: false,
    vigenteDesde: hoy, vigenteHasta: "", notas: "", activo: true,
  };
}

export default function TarifasAbm({ tarifas, hoy }: { tarifas: TarifaFila[]; hoy: string }) {
  const router = useRouter();
  const [form, setForm] = useState<Borrador | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [borrar, setBorrar] = useState<string | null>(null);

  const set = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  function editar(t: TarifaFila) {
    setError(null);
    setForm({
      ...t,
      precio: String(t.precio),
      tipoContenedor: t.tipoContenedor ?? "",
      tipoCarga: t.tipoCarga ?? "",
      notas: t.notas ?? "",
    });
  }

  function validarLocal(f: Borrador): string | null {
    if (!f.origen.trim() || !f.destino.trim()) return "Origen y destino son obligatorios";
    const p = parseFloat(f.precio);
    if (!Number.isFinite(p) || p <= 0) return "El precio debe ser mayor a 0";
    if (!f.vigenteDesde) return "Indicá desde cuándo rige";
    if (f.vigenteHasta && f.vigenteHasta < f.vigenteDesde) return "\"Vigente hasta\" no puede ser anterior a \"Vigente desde\"";
    return null;
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const err = validarLocal(form);
    if (err) return setError(err);
    setGuardando(true);
    setError(null);
    try {
      const { id, ...datos } = form;
      const res = await fetch(id ? `/api/tarifas/${id}` : "/api/tarifas", {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datos),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) return setError(j.error ?? "No se pudo guardar");
      setForm(null);
      router.refresh();
    } finally {
      setGuardando(false);
    }
  }

  async function alternarActiva(t: TarifaFila) {
    await fetch(`/api/tarifas/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activo: !t.activo }),
    });
    router.refresh();
  }

  async function eliminar(id: string) {
    await fetch(`/api/tarifas/${id}`, { method: "DELETE" });
    setBorrar(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {form ? (
        <Panel>
          <PanelHeader title={form.id ? "Editar tarifa" : "Nueva tarifa"} />
          <form onSubmit={guardar} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Origen" required htmlFor="t-origen">
                <Input id="t-origen" required maxLength={200} value={form.origen} onChange={(e) => set("origen", e.target.value)} placeholder="Origen" />
              </Field>
              <Field label="Destino" required htmlFor="t-destino">
                <Input id="t-destino" required maxLength={200} value={form.destino} onChange={(e) => set("destino", e.target.value)} placeholder="Destino" />
              </Field>
              <Field label="Precio" required htmlFor="t-precio">
                <Input id="t-precio" required type="number" inputMode="decimal" min="0.01" step="0.01" value={form.precio} onChange={(e) => set("precio", e.target.value)} />
              </Field>
              <Field label="Tipo de contenedor" htmlFor="t-cont" hint="Vacío = cualquiera">
                <Input id="t-cont" list="t-tipos-contenedor" maxLength={20} value={form.tipoContenedor} onChange={(e) => set("tipoContenedor", e.target.value)} placeholder="Cualquiera" />
                <datalist id="t-tipos-contenedor">
                  {TIPOS_CONTENEDOR.map((t) => <option key={t} value={t} />)}
                </datalist>
              </Field>
              <Field label="Tipo de carga" htmlFor="t-carga" hint="Vacío = cualquiera">
                <Input id="t-carga" list="t-tipos-carga" maxLength={200} value={form.tipoCarga} onChange={(e) => set("tipoCarga", e.target.value)} />
                <datalist id="t-tipos-carga">
                  {TIPOS_CARGA.map((t) => <option key={t} value={t} />)}
                </datalist>
              </Field>
              <div className="flex items-end">
                <CheckField className="w-full" label="El precio incluye IVA" checked={form.precioConIva} onChange={(e) => set("precioConIva", e.target.checked)} />
              </div>
              <Field label="Vigente desde" required htmlFor="t-desde">
                <Input id="t-desde" required type="date" value={form.vigenteDesde} onChange={(e) => set("vigenteDesde", e.target.value)} />
              </Field>
              <Field label="Vigente hasta" htmlFor="t-hasta" hint="Vacío = sin vencimiento">
                <Input id="t-hasta" type="date" min={form.vigenteDesde} value={form.vigenteHasta} onChange={(e) => set("vigenteHasta", e.target.value)} />
              </Field>
              <div className="flex items-end">
                <CheckField className="w-full" label="Activa" checked={form.activo} onChange={(e) => set("activo", e.target.checked)} />
              </div>
              <Field label="Notas" htmlFor="t-notas" className="sm:col-span-2 lg:col-span-3">
                <Textarea id="t-notas" maxLength={1000} value={form.notas} onChange={(e) => set("notas", e.target.value)} />
              </Field>
            </div>
            {error && <FormMessage>{error}</FormMessage>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <ActionButton size="md" variant="secondary" onClick={() => setForm(null)}>Cancelar</ActionButton>
              <ActionButton size="md" type="submit" disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</ActionButton>
            </div>
          </form>
        </Panel>
      ) : (
        <div className="flex justify-end">
          <ActionButton size="md" onClick={() => { setError(null); setForm(vacio(hoy)); }}>
            <Plus aria-hidden /> Nueva tarifa
          </ActionButton>
        </div>
      )}

      {tarifas.length === 0 ? (
        <EmptyState icon={Tags} title="Sin tarifas cargadas" description="Cargá precios por recorrido para que los presupuestos tengan un precio sugerido." />
      ) : (
        <TableShell>
          <table className={tableCls}>
            <TableHead
              headers={[
                "Recorrido",
                { label: "Contenedor / carga", className: "hidden sm:table-cell" },
                { label: "Precio", className: "text-right" },
                { label: "Vigencia", className: "hidden md:table-cell" },
                "",
              ]}
            />
            <tbody className={tbodyCls}>
              {tarifas.map((t) => {
                const vencida = !!t.vigenteHasta && t.vigenteHasta < hoy;
                const futura = t.vigenteDesde > hoy;
                return (
                  <tr key={t.id} className={rowCls(false, !t.activo || vencida ? "opacity-60" : undefined)}>
                    <td className={tdCls}>
                      <span className="font-medium text-navy">{t.origen} → {t.destino}</span>
                      {t.notas && <span className="block max-w-xs truncate text-xs text-acero">{t.notas}</span>}
                    </td>
                    <td className={`${tdCls} hidden sm:table-cell text-navy`}>
                      {t.tipoContenedor ?? <span className="text-acero">cualquiera</span>}
                      <span className="block text-xs text-acero">{t.tipoCarga ?? "cualquier carga"}</span>
                    </td>
                    <td className={`${tdCls} text-right whitespace-nowrap`}>
                      <span className="font-semibold text-navy tabular-nums">{pesos(t.precio)}</span>
                      <span className="block text-[11px] text-acero">{t.precioConIva ? "IVA incluido" : "+ IVA"}</span>
                    </td>
                    <td className={`${tdCls} hidden md:table-cell whitespace-nowrap text-navy`}>
                      {fechaCorta(t.vigenteDesde)} – {t.vigenteHasta ? fechaCorta(t.vigenteHasta) : "sin fin"}
                      <div className="mt-0.5 flex gap-1">
                        {!t.activo && <Pill>Inactiva</Pill>}
                        {vencida && <Pill tone="danger">Vencida</Pill>}
                        {futura && <Pill tone="info">Futura</Pill>}
                      </div>
                    </td>
                    <td className={`${tdCls} text-right whitespace-nowrap`}>
                      {borrar === t.id ? (
                        <span className="inline-flex items-center gap-1">
                          <span className="text-xs text-acero">¿Eliminar?</span>
                          <ActionButton variant="danger" onClick={() => eliminar(t.id)}>Sí</ActionButton>
                          <ActionButton variant="ghost" onClick={() => setBorrar(null)}>No</ActionButton>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <ActionButton variant="ghost" onClick={() => alternarActiva(t)}>{t.activo ? "Desactivar" : "Activar"}</ActionButton>
                          <ActionButton variant="ghost" onClick={() => editar(t)} aria-label="Editar"><Pencil aria-hidden /></ActionButton>
                          <ActionButton variant="danger" onClick={() => setBorrar(t.id)} aria-label="Eliminar"><Trash2 aria-hidden /></ActionButton>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableShell>
      )}
    </div>
  );
}
