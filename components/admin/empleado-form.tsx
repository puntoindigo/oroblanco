"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { CheckField, Field, FormActions, FormMessage, FormSection, Input } from "@/components/ui/form";

const CATEGORIAS = [
  "Conductor 1ra Categoría",
  "Conductor 2da Categoría",
  "Conductor 3ra Categoría",
  "Ayudante",
];

type EmpleadoValues = {
  nombre: string;
  apellido: string;
  cuit: string;
  categoria: string;
  fechaIngreso: string;
  activo: boolean;
};

type Props = {
  empleadoId?: string;
  initial?: Partial<EmpleadoValues>;
};

const EMPTY: EmpleadoValues = {
  nombre: "",
  apellido: "",
  cuit: "",
  categoria: "",
  fechaIngreso: "",
  activo: true,
};

export default function EmpleadoForm({ empleadoId, initial }: Props) {
  const router = useRouter();
  const isEdit = !!empleadoId;
  const [v, setV] = useState<EmpleadoValues>({ ...EMPTY, ...initial });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function set(key: keyof EmpleadoValues, val: string | boolean) {
    setV((prev) => ({ ...prev, [key]: val }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const body = {
      nombre: v.nombre.trim(),
      apellido: v.apellido.trim() || null,
      cuit: v.cuit.trim() || null,
      categoria: v.categoria.trim() || null,
      fechaIngreso: v.fechaIngreso || null,
      activo: v.activo,
    };

    try {
      const res = await fetch(
        isEdit ? `/api/empleados/${empleadoId}` : "/api/empleados",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error((j as { error?: string }).error ?? "Error al guardar");
      }
      router.push("/admin/empleados");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl">
      <Panel>
        <FormSection title="Datos personales">
          <Field label="Nombre" required>
            <Input type="text" value={v.nombre} onChange={(e) => set("nombre", e.target.value)} placeholder="José" required />
          </Field>
          <Field label="Apellido">
            <Input type="text" value={v.apellido} onChange={(e) => set("apellido", e.target.value)} placeholder="Torres" />
          </Field>
          <Field label="CUIL">
            <Input type="text" value={v.cuit} onChange={(e) => set("cuit", e.target.value)} placeholder="20-12345678-9" />
          </Field>
        </FormSection>

        <FormSection title="Datos laborales">
          <Field label="Fecha de ingreso">
            <Input type="date" value={v.fechaIngreso} onChange={(e) => set("fechaIngreso", e.target.value)} />
          </Field>
          <Field label="Categoría">
            <Input
              type="text"
              list="categorias-list"
              value={v.categoria}
              onChange={(e) => set("categoria", e.target.value)}
              placeholder="Seleccioná o escribí"
            />
            <datalist id="categorias-list">
              {CATEGORIAS.map((c) => <option key={c} value={c} />)}
            </datalist>
          </Field>
          <CheckField
            id="activo"
            label="Empleado activo"
            checked={v.activo}
            onChange={(e) => set("activo", e.target.checked)}
            className="sm:col-span-2"
          />
        </FormSection>

        {error && <FormMessage className="mt-4">{error}</FormMessage>}

        <FormActions>
          <ActionButton type="submit" size="md" disabled={loading || !v.nombre.trim()}>
            {loading ? "Guardando..." : isEdit ? "Guardar cambios" : "Crear empleado"}
          </ActionButton>
          <ActionButton variant="secondary" size="md" onClick={() => router.back()}>
            Cancelar
          </ActionButton>
        </FormActions>
      </Panel>
    </form>
  );
}
