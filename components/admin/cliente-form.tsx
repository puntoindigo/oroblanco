"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { Field, FormActions, FormMessage, FormSection, Input, Select, Textarea } from "@/components/ui/form";

type ClienteData = {
  id: string;
  nombre: string;
  empresa: string | null;
  email: string | null;
  tel: string | null;
  cuit: string | null;
  condicionIva?: string | null;
  notas: string | null;
};

export default function ClienteForm({ cliente }: { cliente?: ClienteData }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [empresa, setEmpresa] = useState(cliente?.empresa ?? "");
  const isEdit = !!cliente;

  const handleEmpresaChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setEmpresa(e.target.value);
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const form = e.currentTarget;
    const data = Object.fromEntries(
      [...new FormData(form).entries()].map(([k, v]) => [k, String(v)])
    );

    const url = isEdit ? `/api/clientes/${cliente!.id}` : "/api/clientes";
    const method = isEdit ? "PATCH" : "POST";

    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
      router.push("/admin/clientes");
      router.refresh();
    } catch (e) {
      setError((e instanceof Error && e.message) || "Error al guardar. Revisá los datos.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl">
      <Panel>
        <FormSection title="Datos del cliente" description="Razón social, contacto y condición frente al IVA.">
          {(!isEdit || !empresa.trim()) && (
            <Field label="Nombre" required span="full">
              <Input name="nombre" required defaultValue={cliente?.nombre} placeholder="Juan García" />
            </Field>
          )}

          <Field label="Empresa" span="full">
            <Input name="empresa" value={empresa} onChange={handleEmpresaChange} placeholder="Razón social" />
          </Field>

          {isEdit && empresa.trim() && (
            <Field label="Nombre del contacto" span="full">
              <Input name="nombre" defaultValue={cliente?.nombre} placeholder="Juan García" />
            </Field>
          )}

          <Field label="Teléfono">
            <Input name="tel" type="tel" defaultValue={cliente?.tel ?? ""} placeholder="341 555-0000" />
          </Field>

          <Field label="CUIT">
            <Input name="cuit" defaultValue={cliente?.cuit ?? ""} placeholder="20-12345678-9" />
          </Field>

          <Field label="Condición IVA">
            <Select name="condicionIva" defaultValue={cliente?.condicionIva ?? ""}>
              <option value="">— Sin definir (Factura B) —</option>
              <option value="RI">Responsable Inscripto (Factura A)</option>
              <option value="MONOTRIBUTO">Monotributo (Factura B)</option>
              <option value="EXENTO">Exento (Factura B)</option>
              <option value="CONSUMIDOR_FINAL">Consumidor final (Factura B)</option>
            </Select>
          </Field>

          <Field label="Email" span="full">
            <Input name="email" type="email" defaultValue={cliente?.email ?? ""} placeholder="contacto@empresa.com" />
          </Field>
        </FormSection>

        <FormSection title="Notas" columns={1}>
          <Field label="Notas">
            <Textarea
              name="notas"
              rows={3}
              defaultValue={cliente?.notas ?? ""}
              placeholder="Observaciones internas sobre este cliente..."
            />
          </Field>
        </FormSection>

        {error && <FormMessage className="mt-4">{error}</FormMessage>}

        <FormActions>
          <ActionButton type="submit" size="md" disabled={loading}>
            {loading ? "Guardando..." : isEdit ? "Guardar cambios" : "Crear cliente"}
          </ActionButton>
          <ActionButton variant="secondary" size="md" onClick={() => router.back()}>
            Cancelar
          </ActionButton>
        </FormActions>
      </Panel>
    </form>
  );
}
