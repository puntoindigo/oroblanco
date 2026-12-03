"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TIPOS_DOCUMENTO } from "@/lib/vencimientos";
import { Panel } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { Field, FormActions, FormMessage, FormSection, Input, Select, Textarea } from "@/components/ui/form";

type Opt = { id: string; label: string };

const MAX_ARCHIVO = 4 * 1024 * 1024;
const TIPOS_ARCHIVO = ["application/pdf", "image/jpeg", "image/png"];

export default function DocumentoForm({
  empleados,
  vehiculos,
  inicial,
}: {
  empleados: Opt[];
  vehiculos: Opt[];
  inicial: { tipo?: string; empleadoId?: string; vehiculoId?: string };
}) {
  const router = useRouter();
  const [tipo, setTipo] = useState(inicial.tipo && TIPOS_DOCUMENTO[inicial.tipo] ? inicial.tipo : "vtv");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const def = TIPOS_DOCUMENTO[tipo];
  const muestraChofer = def?.aplica === "chofer" || def?.aplica === "ambos" || !!inicial.empleadoId;
  const muestraVehiculo = def?.aplica === "vehiculo" || def?.aplica === "ambos" || !!inicial.vehiculoId;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    const fd = new FormData(e.currentTarget);
    const archivo = fd.get("archivo");
    const conArchivo = archivo instanceof File && archivo.size > 0;
    const link = String(fd.get("url") ?? "").trim();
    if (link && !/^https?:\/\//i.test(link)) {
      setError("El link tiene que empezar con http:// o https://");
      setGuardando(false);
      return;
    }
    if (conArchivo) {
      if (archivo.size > MAX_ARCHIVO) {
        setError("El archivo supera 4 MB.");
        setGuardando(false);
        return;
      }
      if (!TIPOS_ARCHIVO.includes(archivo.type)) {
        setError("Solo PDF, JPG o PNG.");
        setGuardando(false);
        return;
      }
    } else {
      fd.delete("archivo");
    }
    try {
      const res = await fetch(
        "/api/documentos",
        conArchivo
          ? { method: "POST", body: fd }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(Object.fromEntries(fd.entries())),
            }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Error al guardar");
      router.push(inicial.empleadoId || inicial.vehiculoId ? "/admin/vencimientos" : "/admin/documentos");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="max-w-2xl">
      <Panel>
        <FormSection title="Documento" description="Tipo, a quién corresponde y vigencia.">
          <Field label="Tipo" required>
            <Select name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {Object.entries(TIPOS_DOCUMENTO).map(([k, t]) => (
                <option key={k} value={k}>{t.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Nombre" required>
            <Input name="nombre" required defaultValue={def?.label ?? ""} key={tipo} />
          </Field>

          {muestraChofer && (
            <Field label="Chofer">
              <Select name="empleadoId" defaultValue={inicial.empleadoId ?? ""}>
                <option value="">— Ninguno —</option>
                {empleados.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </Select>
            </Field>
          )}
          {muestraVehiculo && (
            <Field label="Vehículo">
              <Select name="vehiculoId" defaultValue={inicial.vehiculoId ?? ""}>
                <option value="">— Ninguno —</option>
                {vehiculos.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </Select>
            </Field>
          )}

          <Field label="Fecha de emisión">
            <Input name="fecha" placeholder="DD/MM/AAAA" maxLength={10} inputMode="numeric" />
          </Field>
          {def?.alertaDias !== null && (
            <Field label="Vencimiento" required hint={`Avisa ${def?.alertaDias} días antes.`}>
              <Input name="vencimiento" required placeholder="DD/MM/AAAA" maxLength={10} inputMode="numeric" pattern="\d{1,2}/\d{1,2}/\d{4}" />
            </Field>
          )}
        </FormSection>

        <FormSection title="Archivo" description="Subí el archivo o pegá un link.">
          <Field label="Archivo (PDF, JPG o PNG · máx. 4 MB)" span="full" hint="Se guarda en privado: solo lo ven los administradores.">
            <Input name="archivo" type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" />
          </Field>
          <Field label="O link al archivo (Drive…)" span="full">
            <Input name="url" type="url" placeholder="https://…" pattern="https?://.+" />
          </Field>
          <Field label="Notas" span="full">
            <Textarea name="notas" rows={2} />
          </Field>
        </FormSection>

        {error && <FormMessage className="mt-4">{error}</FormMessage>}
        <FormActions>
          <ActionButton type="submit" size="md" disabled={guardando}>
            {guardando ? "Guardando..." : "Guardar documento"}
          </ActionButton>
          <ActionButton variant="secondary" size="md" onClick={() => router.back()}>
            Cancelar
          </ActionButton>
        </FormActions>
      </Panel>
    </form>
  );
}
