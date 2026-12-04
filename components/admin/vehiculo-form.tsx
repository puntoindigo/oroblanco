"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ESTADOS_TPR, TIPOS_VEHICULO } from "@/lib/constants";
import { Panel } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { CheckField, Field, FormActions, FormMessage, FormSection, Input, Select } from "@/components/ui/form";

type VehiculoFormData = {
  id?: string;
  patente?: string;
  marca?: string;
  modelo?: string;
  anio?: number | null;
  tipo?: string;
  motor?: string | null;
  chasis?: string | null;
  ciaSeguro?: string | null;
  kmActual?: number | null;
  activo?: boolean;
  tpr?: string | null;
  telepase?: string | null;
  telepaseAlta?: Date | string | null;
};

export default function VehiculoForm({ vehiculo, companiaPoliza }: { vehiculo?: VehiculoFormData; companiaPoliza?: string | null }) {
  const router = useRouter();
  const isEdit = !!vehiculo?.id;

  const [form, setForm] = useState({
    patente: vehiculo?.patente ?? "",
    marca: vehiculo?.marca ?? "",
    modelo: vehiculo?.modelo ?? "",
    anio: vehiculo?.anio?.toString() ?? "",
    tipo: vehiculo?.tipo ?? "Camión",
    motor: vehiculo?.motor ?? "",
    chasis: vehiculo?.chasis ?? "",
    ciaSeguro: vehiculo?.ciaSeguro ?? "",
    kmActual: vehiculo?.kmActual?.toString() ?? "",
    activo: vehiculo?.activo ?? true,
    tpr: vehiculo?.tpr ?? "",
    telepase: vehiculo?.telepase ?? "",
    telepaseAlta: vehiculo?.telepaseAlta ? new Date(vehiculo.telepaseAlta).toISOString().slice(0, 10) : "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const url = isEdit ? `/api/vehiculos/${vehiculo!.id}` : "/api/vehiculos";
      const method = isEdit ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        // Editando no se manda `tpr`: se guarda aparte desde la tarjeta TPR de la ficha.
        body: JSON.stringify(isEdit ? { ...form, tpr: undefined } : form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Error al guardar (${res.status})`);
      router.push("/admin/vehiculos");
      router.refresh();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl">
      <Panel>
        <FormSection title="Datos del vehículo">
          <Field label="Patente" required>
            <Input
              value={form.patente}
              onChange={(e) => setForm({ ...form, patente: e.target.value.toUpperCase() })}
              required placeholder="ABC123"
              className="font-mono uppercase"
            />
          </Field>
          <Field label="Tipo">
            <Select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
              {TIPOS_VEHICULO.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Marca" required>
            <Input
              value={form.marca}
              onChange={(e) => setForm({ ...form, marca: e.target.value })}
              required placeholder="Mercedes-Benz"
            />
          </Field>
          <Field label="Modelo" required>
            <Input
              value={form.modelo}
              onChange={(e) => setForm({ ...form, modelo: e.target.value })}
              required placeholder="Atego 1726"
            />
          </Field>
          <Field label="Año">
            <Input
              value={form.anio}
              onChange={(e) => setForm({ ...form, anio: e.target.value })}
              type="number" inputMode="numeric" placeholder="2020" min={1980} max={2030}
            />
          </Field>
          <Field label="Km actual (odómetro)">
            <Input
              value={form.kmActual}
              onChange={(e) => setForm({ ...form, kmActual: e.target.value.replace(/\D/g, "") })}
              inputMode="numeric" placeholder="120000"
            />
          </Field>
          {isEdit && (
            <CheckField
              id="activo"
              label="Vehículo activo"
              checked={form.activo}
              onChange={(e) => setForm({ ...form, activo: e.target.checked })}
              className="self-end"
            />
          )}
        </FormSection>

        {/* En la ficha el estado TPR se cambia al toque desde su tarjeta; acá solo al crear. */}
        {!isEdit && <FormSection title="Terminal TPR" description="Si entra a la terminal, tiene que estar dado de alta y con la documentación aprobada en DocUX.">
          <Field label="Estado en TPR" span="full">
            <Select value={form.tpr} onChange={(e) => setForm({ ...form, tpr: e.target.value })}>
              <option value="">— Sin indicar —</option>
              {Object.entries(ESTADOS_TPR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
        </FormSection>}

        <FormSection title="Seguro y datos técnicos">
          <Field
            label="Compañía de seguro"
            hint={
              companiaPoliza ? (
                <span className="text-amber-700">
                  La última póliza cargada es de <strong>{companiaPoliza}</strong>.{" "}
                  <button type="button" className="underline" onClick={() => setForm({ ...form, ciaSeguro: companiaPoliza })}>
                    Usar esa
                  </button>
                </span>
              ) : undefined
            }
          >
            <Input
              value={form.ciaSeguro}
              onChange={(e) => setForm({ ...form, ciaSeguro: e.target.value })}
              placeholder="Federación Patronal"
            />
          </Field>
          <Field label="Tag TelePASE">
            <Input
              value={form.telepase}
              onChange={(e) => setForm({ ...form, telepase: e.target.value })}
              placeholder="Número del tag"
            />
          </Field>
          <Field label="Alta del tag">
            <Input type="date" value={form.telepaseAlta} onChange={(e) => setForm({ ...form, telepaseAlta: e.target.value })} />
          </Field>
          <Field label="Nro. motor">
            <Input
              value={form.motor}
              onChange={(e) => setForm({ ...form, motor: e.target.value })}
              placeholder="Motor..."
            />
          </Field>
          <Field label="Nro. chasis">
            <Input
              value={form.chasis}
              onChange={(e) => setForm({ ...form, chasis: e.target.value })}
              placeholder="Chasis..."
            />
          </Field>
        </FormSection>

        {error && <FormMessage className="mt-4">{error}</FormMessage>}

        <FormActions>
          <ActionButton type="submit" size="md" disabled={saving}>
            {saving ? "Guardando..." : isEdit ? "Guardar cambios" : "Agregar vehículo"}
          </ActionButton>
          <ActionButton variant="secondary" size="md" onClick={() => router.back()}>
            Cancelar
          </ActionButton>
        </FormActions>
      </Panel>
    </form>
  );
}
