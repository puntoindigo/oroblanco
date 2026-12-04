"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { esRemolque } from "@/lib/constants";
import { cbuDigitosOk, normalizarCbu } from "@/lib/cuenta-bancaria";
import { CheckField, Field, FormActions, FormMessage, FormSection, Input, Select } from "@/components/ui/form";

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
  fechaBaja: string;
  activo: boolean;
  vehiculoId: string;
  acopladoId: string;
  cbu: string;
  alias: string;
};

export type VehiculoOpcion = { id: string; patente: string; marca: string; modelo: string; activo: boolean; tipo: string; choferes: string[] };

type Props = {
  empleadoId?: string;
  initial?: Partial<EmpleadoValues>;
  vehiculos?: VehiculoOpcion[];
};

const EMPTY: EmpleadoValues = {
  nombre: "",
  apellido: "",
  cuit: "",
  categoria: "",
  fechaIngreso: "",
  fechaBaja: "",
  activo: true,
  vehiculoId: "",
  acopladoId: "",
  cbu: "",
  alias: "",
};

/** Opciones de un select de vehículo: tractores o remolques (más el elegido, aunque no encaje). */
function opcionesVehiculo(vehiculos: VehiculoOpcion[], elegido: string, remolque: boolean) {
  return vehiculos
    .filter((x) => x.id === elegido || (x.activo && esRemolque(x.tipo) === remolque))
    .map((x) => {
      const otros = x.choferes.filter(Boolean);
      return (
        <option key={x.id} value={x.id}>
          {x.patente} · {x.tipo} {x.marca} {x.modelo}
          {otros.length ? ` (también: ${otros.join(", ")})` : ""}
        </option>
      );
    });
}

export default function EmpleadoForm({ empleadoId, initial, vehiculos = [] }: Props) {
  const router = useRouter();
  const isEdit = !!empleadoId;
  const [v, setV] = useState<EmpleadoValues>({ ...EMPTY, ...initial });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function set(key: keyof EmpleadoValues, val: string | boolean) {
    setV((prev) => ({ ...prev, [key]: val }));
  }

  const cbuDig = normalizarCbu(v.cbu) ?? "";
  const cbuAviso = cbuDig && !cbuDigitosOk(cbuDig)
    ? cbuDig.length !== 22 ? `Tiene ${cbuDig.length} dígitos: un CBU/CVU tiene 22.` : "Los dígitos verificadores no coinciden: revisá que esté bien copiado."
    : null;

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
      fechaBaja: v.fechaBaja || null,
      activo: v.activo,
      vehiculoId: v.vehiculoId || null,
      acopladoId: v.acopladoId || null,
      cbu: v.cbu.trim() || null,
      alias: v.alias.trim() || null,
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

        <FormSection title="Datos para pagarle" description="CBU/CVU o alias de la cuenta donde cobra (con uno alcanza).">
          <Field label="CBU / CVU" error={cbuAviso ?? undefined}>
            <Input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={v.cbu}
              onChange={(e) => set("cbu", e.target.value)}
              placeholder="22 dígitos"
              className="font-mono"
            />
          </Field>
          <Field label="Alias">
            <Input
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              value={v.alias}
              onChange={(e) => set("alias", e.target.value)}
              placeholder="nombre.apellido.banco"
              className="font-mono"
            />
          </Field>
        </FormSection>

        <FormSection title="Datos laborales">
          <Field label="Fecha de ingreso">
            <Input type="date" value={v.fechaIngreso} onChange={(e) => set("fechaIngreso", e.target.value)} />
          </Field>
          <Field label="Fecha de baja" hint="Al cargarla, el empleado pasa a inactivo.">
            <Input
              type="date"
              value={v.fechaBaja}
              min={v.fechaIngreso || undefined}
              onChange={(e) => setV((prev) => ({ ...prev, fechaBaja: e.target.value, activo: e.target.value ? false : prev.activo }))}
            />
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
          <Field label="Camión / tractor" hint="El que maneja habitualmente. Aparece en la ficha y en el listado de vehículos.">
            <Select value={v.vehiculoId} onChange={(e) => set("vehiculoId", e.target.value)}>
              <option value="">Sin asignar</option>
              {opcionesVehiculo(vehiculos, v.vehiculoId, false)}
            </Select>
          </Field>
          <Field label="Semi / acoplado" hint="Lo que lleva enganchado habitualmente.">
            <Select value={v.acopladoId} onChange={(e) => set("acopladoId", e.target.value)}>
              <option value="">Sin asignar</option>
              {opcionesVehiculo(vehiculos, v.acopladoId, true)}
            </Select>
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
