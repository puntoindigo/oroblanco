"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { Field, FormActions, FormMessage, FormSection, Input, Select } from "@/components/ui/form";
import { TIPOS_GASTO } from "@/lib/constants";

type GastoValues = {
  fecha: string; // YYYY-MM-DD
  descripcion: string;
  monto: string;
  tipo: string;
  nroComprobante: string;
  vehiculoId: string;
  empleadoId: string;
};

type Props = {
  gastoId: string;
  initial: GastoValues;
  /** Motivo por el que el gasto no se puede editar (vinculado a otro registro); null si está libre. */
  bloqueo: string | null;
  vehiculos: { id: string; patente: string; marca: string; modelo: string }[];
  empleados: { id: string; nombre: string; apellido: string | null }[];
};

const nombreEmp = (e: { nombre: string; apellido: string | null }) => [e.nombre, e.apellido].filter(Boolean).join(" ");

export default function GastoForm({ gastoId, initial, bloqueo, vehiculos, empleados }: Props) {
  const router = useRouter();
  const [v, setV] = useState<GastoValues>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const bloqueado = !!bloqueo;

  function set(key: keyof GastoValues, val: string) {
    setV((prev) => ({ ...prev, [key]: val }));
  }

  const montoNum = Number(v.monto.replace(",", "."));
  const montoValido = v.monto.trim() !== "" && Number.isFinite(montoNum) && montoNum > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (bloqueado) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/gastos/${gastoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha: v.fecha,
          descripcion: v.descripcion.trim(),
          monto: v.monto.trim(),
          tipo: v.tipo,
          nroComprobante: v.nroComprobante.trim(),
          vehiculoId: v.vehiculoId,
          empleadoId: v.empleadoId,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error((j as { error?: string }).error ?? "Error al guardar");
      }
      router.push("/admin/gastos");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl">
      <Panel>
        {bloqueo && (
          <FormMessage tone="warning" className="mb-5">
            <strong>No se puede editar este gasto:</strong> {bloqueo}. Modificalo desde ese registro.
          </FormMessage>
        )}
        <fieldset disabled={bloqueado || loading} className="contents">
          <FormSection title="Datos del gasto">
            <Field label="Fecha" required>
              <Input type="date" value={v.fecha} onChange={(e) => set("fecha", e.target.value)} min="2000-01-01" max="2100-12-31" required />
            </Field>
            <Field label="Monto (ARS)" required error={v.monto && !montoValido ? "Tiene que ser mayor a 0" : undefined}>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                value={v.monto}
                onChange={(e) => set("monto", e.target.value)}
                aria-invalid={!!v.monto && !montoValido}
                required
              />
            </Field>
            <Field label="Descripción" required span="full">
              <Input type="text" value={v.descripcion} onChange={(e) => set("descripcion", e.target.value)} maxLength={500} required />
            </Field>
            <Field label="Tipo">
              <Select value={v.tipo} onChange={(e) => set("tipo", e.target.value)}>
                {Object.entries(TIPOS_GASTO).map(([val, l]) => <option key={val} value={val}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Nro. comprobante">
              <Input type="text" value={v.nroComprobante} onChange={(e) => set("nroComprobante", e.target.value)} maxLength={100} />
            </Field>
          </FormSection>

          <FormSection title="Vínculos">
            <Field label="Vehículo">
              <Select value={v.vehiculoId} onChange={(e) => set("vehiculoId", e.target.value)}>
                <option value="">— Sin vehículo —</option>
                {vehiculos.map((x) => <option key={x.id} value={x.id}>{x.patente} · {x.marca} {x.modelo}</option>)}
              </Select>
            </Field>
            <Field label="Empleado" hint="Si es un adelanto o viático, se sugiere descontarlo en su próxima liquidación.">
              <Select value={v.empleadoId} onChange={(e) => set("empleadoId", e.target.value)}>
                <option value="">— Sin empleado —</option>
                {empleados.map((x) => <option key={x.id} value={x.id}>{nombreEmp(x)}</option>)}
              </Select>
            </Field>
          </FormSection>
        </fieldset>

        {error && <FormMessage className="mt-4">{error}</FormMessage>}

        <FormActions>
          <ActionButton type="submit" size="md" disabled={bloqueado || loading || !montoValido || !v.descripcion.trim() || !v.fecha}>
            {loading ? "Guardando..." : "Guardar cambios"}
          </ActionButton>
          <ActionButton variant="secondary" size="md" onClick={() => router.push("/admin/gastos")}>
            {bloqueado ? "Volver" : "Cancelar"}
          </ActionButton>
        </FormActions>
      </Panel>
    </form>
  );
}
