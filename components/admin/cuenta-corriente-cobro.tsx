"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { Field, FormActions, FormMessage, FormSection, Input, Select, labelCls } from "@/components/ui/form";

type Pendiente = { id: string; comprobante: string; fecha: string; pendiente: number; dias: number; viaje: string | null };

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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <ActionButton size="md" onClick={() => setAbierto(true)}>
          <Plus aria-hidden /> Registrar cobro
        </ActionButton>
        {ok && <FormMessage tone="success" className="py-2">{ok}</FormMessage>}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit}>
      <Panel>
        <FormSection title="Registrar cobro" columns={3}>
          <Field label="Fecha" required>
            <Input name="fecha" type="date" required defaultValue={hoyISO()} />
          </Field>
          <Field label="Monto" required>
            <Input
              inputMode="decimal"
              required
              value={monto}
              onChange={(e) => setMonto(e.target.value.replace(/[^\d.,]/g, ""))}
              placeholder="0,00"
              className="tabular-nums"
            />
          </Field>
          <Field label="Forma" required>
            <Select name="tipo" defaultValue="transferencia">
              {Object.entries(tipos).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
          </Field>
          <Field label="Nº cheque / operación">
            <Input name="nroCheque" maxLength={50} />
          </Field>
          <Field label="Acreditación">
            <Input name="fechaAcreditacion" type="date" />
          </Field>
          <Field label="Notas">
            <Input name="notas" maxLength={2000} />
          </Field>
        </FormSection>

        <section className="pt-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className={labelCls}>Aplicar a facturas</span>
            <ActionButton variant="ghost" onClick={autoAplicar}>
              Repartir automático (más viejas primero)
            </ActionButton>
          </div>
          {pendientes.length === 0 ? (
            <p className="text-sm text-acero">No hay facturas pendientes: el cobro queda a cuenta.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-navy/8">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-navy/5">
                  {pendientes.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 pr-2 pl-3 font-mono text-xs whitespace-nowrap text-navy">{p.comprobante}</td>
                      <td className="hidden py-2 pr-2 text-xs text-acero sm:table-cell">
                        {new Date(p.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" })} · {p.dias} días{p.viaje ? ` · ${p.viaje}` : ""}
                      </td>
                      <td className="py-2 pr-2 text-right whitespace-nowrap tabular-nums">{pesos(p.pendiente)}</td>
                      <td className="w-32 py-2 pr-3 sm:w-36">
                        <Input
                          inputMode="decimal"
                          value={aplic[p.id] ?? ""}
                          onChange={(e) => setAplic((a) => ({ ...a, [p.id]: e.target.value.replace(/[^\d.,]/g, "") }))}
                          placeholder="0"
                          aria-label={`Aplicar a ${p.comprobante}`}
                          className="h-10 text-right tabular-nums sm:h-9"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className={`mt-2 text-xs ${aplicado > (montoNum || 0) + 0.01 ? "text-red-600" : "text-acero"}`}>
            Aplicado {pesos(aplicado)} de {pesos(Number.isFinite(montoNum) ? montoNum : 0)}
            {Number.isFinite(montoNum) && montoNum - aplicado > 0.01 ? ` · ${pesos(r2(montoNum - aplicado))} queda a cuenta` : ""}
          </p>
        </section>

        {error && <FormMessage className="mt-4">{error}</FormMessage>}
        <FormActions>
          <ActionButton type="submit" size="md" disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar cobro"}
          </ActionButton>
          <ActionButton variant="secondary" size="md" onClick={() => setAbierto(false)}>
            Cancelar
          </ActionButton>
        </FormActions>
      </Panel>
    </form>
  );
}
