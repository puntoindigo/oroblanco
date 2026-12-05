"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ARMADORES, PROVINCIAS, TIPOS_CARGA, TIPOS_CONTENEDOR } from "@/lib/constants";
import ClienteCombobox from "@/components/admin/cliente-combobox";
import AsignacionViaje from "@/components/admin/asignacion-viaje";
import Link from "next/link";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { Field, FormActions, FormMessage, FormSection, Input, Select, Textarea } from "@/components/ui/form";

type VehiculoOpt = { id: string; patente: string; marca: string; modelo: string };
type FacturaItem = { id: string; tipo: string; puntoVenta: string; numero: string; total: number; viajeId: string | null };

type ViajeData = {
  id: string;
  fecha: Date | null;
  origen: string;
  destino: string;
  tipoCarga: string;
  pesoVgm: number | null;
  tara: number | null;
  cliente: string;
  empresa: string | null;
  clienteEmail: string | null;
  clienteTel: string | null;
  clienteId: string | null;
  precio: number | null;
  notas: string | null;
  nroRemito: string | null;
  estado: string;
  vehiculoId: string | null;
  empleadoId?: string | null;
  contenedorNum?: string | null;
  tipoContenedor?: string | null;
  booking?: string | null;
  armador?: string | null;
  buque?: string | null;
  voyageNum?: string | null;
};

const ESTADOS = [
  { value: "PRESUPUESTO", label: "Presupuesto" },
  { value: "PENDIENTE", label: "Pendiente" },
  { value: "EN_CURSO", label: "En curso" },
  { value: "EN_TPR", label: "En TPR" },
  { value: "EIR_RECIBIDO", label: "EIR recibido" },
  { value: "FACTURADO", label: "Facturado" },
  { value: "COBRADO", label: "Cobrado" },
  { value: "CANCELADO", label: "Cancelado" },
];

/** Convierte Date/ISO → DD/MM/AAAA para mostrar en el input */
function toArgDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = new Date(d);
  const day = String(date.getUTCDate()).padStart(2, "0");
  const mon = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${mon}/${date.getUTCFullYear()}`;
}

/** Convierte DD/MM/AAAA → YYYY-MM-DD para la API */
function fromArgDate(s: string): string {
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return "";
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/** Formatea número como pesos argentinos: 450000 → "450.000" */
function formatPesos(n: number | null | undefined): string {
  if (n == null) return "";
  return n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
}

/** Parsea pesos con separadores → número: "450.000" → 450000 */
function parsePesos(s: string): string {
  // quitar puntos de miles (es-AR usa punto), reemplazar coma decimal
  return s.replace(/\./g, "").replace(",", ".").trim();
}

export default function ViajeForm({
  viaje,
  vehiculos = [],
  facturasVinculadas = [],
  facturasDisponibles = [],
  verPrecios = true,
}: {
  viaje?: ViajeData;
  /** Precio y facturas: solo con acceso a Plata (lib/permisos.ts). Sin acceso, el precio no se toca. */
  verPrecios?: boolean;
  vehiculos?: VehiculoOpt[];
  facturasVinculadas?: FacturaItem[];
  facturasDisponibles?: FacturaItem[];
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fechaStr, setFechaStr] = useState(toArgDate(viaje?.fecha));
  const [precioStr, setPrecioStr] = useState(formatPesos(viaje?.precio));
  const [vinculadas, setVinculadas] = useState(facturasVinculadas);
  const [disponibles, setDisponibles] = useState(facturasDisponibles);
  const [linkingId, setLinkingId] = useState("");
  const [linking, setLinking] = useState(false);
  const [clienteId, setClienteId] = useState<string | null>(viaje?.clienteId ?? null);
  const [clienteNombre, setClienteNombre] = useState<string | null>(
    viaje?.clienteId ? (viaje.empresa?.trim() || viaje.cliente) : null
  );

  const isEdit = !!viaje;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const form = e.currentTarget;
    const data: Record<string, string> = Object.fromEntries(
      [...new FormData(form).entries()].map(([k, v]) => [k, String(v)])
    );

    // Convertir fecha AR → ISO
    data.fecha = fromArgDate(fechaStr);
    // Normalizar precio (quitar separadores de miles)
    if (verPrecios) data.precio = parsePesos(precioStr);
    else delete data.precio;
    // Cliente seleccionado — propagar clienteId y también el nombre de texto (campo requerido en DB)
    if (clienteId) {
      data.clienteId = clienteId;
      if (clienteNombre && !data.cliente) data.cliente = clienteNombre;
    }
    if (!data.cliente && !clienteId) {
      setError("Seleccioná un cliente.");
      setLoading(false);
      return;
    }

    const url = isEdit ? `/api/viajes/${viaje!.id}` : "/api/viajes";
    const method = isEdit ? "PATCH" : "POST";

    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Error al guardar");
      router.push("/admin/viajes");
      router.refresh();
    } catch {
      setError("Error al guardar. Revisá los datos.");
      setLoading(false);
    }
  }

  async function linkFactura() {
    if (!linkingId) return;
    setLinking(true);
    await fetch(`/api/facturas/${linkingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ viajeId: viaje!.id }),
    });
    const f = disponibles.find((x) => x.id === linkingId)!;
    setVinculadas((prev) => [...prev, { ...f, viajeId: viaje!.id }]);
    setDisponibles((prev) => prev.filter((x) => x.id !== linkingId));
    setLinkingId("");
    setLinking(false);
  }

  async function unlinkFactura(facturaId: string) {
    await fetch(`/api/facturas/${facturaId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ viajeId: null }),
    });
    const f = vinculadas.find((x) => x.id === facturaId)!;
    setDisponibles((prev) => [...prev, { ...f, viajeId: null }]);
    setVinculadas((prev) => prev.filter((x) => x.id !== facturaId));
  }

  const totalFacturado = vinculadas.reduce((s, f) => s + f.total, 0);

  return (
    <div className="max-w-3xl space-y-5">
      <form onSubmit={handleSubmit}>
        <Panel>
          <FormSection title="Viaje" description="Estado, fecha y cliente.">
            <SelectField label="Estado" name="estado" defaultValue={viaje?.estado ?? "PENDIENTE"} options={ESTADOS} />

            {/* Fecha en formato es-AR */}
            <Field label="Fecha del viaje">
              <Input
                type="text"
                inputMode="numeric"
                placeholder="DD/MM/AAAA"
                value={fechaStr}
                onChange={(e) => setFechaStr(e.target.value)}
                maxLength={10}
              />
            </Field>

            {/* Cliente */}
            <Field
              span="full"
              label={
                <>
                  Cliente <span className="text-oro">*</span>
                  {clienteId && (
                    <Link href={`/admin/clientes/${clienteId}`} className="ml-2 font-normal normal-case tracking-normal text-navy-light hover:underline">
                      ver perfil →
                    </Link>
                  )}
                </>
              }
            >
              <ClienteCombobox
                value={clienteId}
                clienteNombre={clienteNombre ?? undefined}
                onChange={(id, c) => {
                  setClienteId(id);
                  setClienteNombre(id && c ? (c.empresa?.trim() || c.nombre) : null);
                }}
              />
            </Field>
          </FormSection>

          <FormSection title="Ruta y carga">
            <ProvinciasSelect label="Origen" name="origen" required defaultValue={viaje?.origen ?? ""} />
            <ProvinciasSelect label="Destino" name="destino" required defaultValue={viaje?.destino ?? ""} />

            <SelectField
              label="Tipo de carga"
              name="tipoCarga"
              required
              defaultValue={viaje?.tipoCarga ?? "Carga General"}
              options={TIPOS_CARGA.map((t) => ({ value: t, label: t }))}
            />

            <TextField label="Nro. remito" name="nroRemito" placeholder="Número de remito" defaultValue={viaje?.nroRemito ?? ""} />
            <TextField label="Peso VGM (tn)" name="pesoVgm" type="number" placeholder="Toneladas" defaultValue={viaje?.pesoVgm?.toString() ?? ""} />
            <TextField label="Tara (tn)" name="tara" type="number" placeholder="Toneladas" defaultValue={viaje?.tara?.toString() ?? ""} />

            {/* Precio con formato pesos es-AR */}
            {verPrecios && (
            <Field label="Precio (ARS)">
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-acero/70">$</span>
                <Input
                  type="text"
                  inputMode="decimal"
                  placeholder="Precio"
                  value={precioStr}
                  onChange={(e) => setPrecioStr(e.target.value)}
                  onBlur={() => {
                    const n = parseFloat(parsePesos(precioStr));
                    if (!isNaN(n)) setPrecioStr(formatPesos(n));
                  }}
                  className="pl-7 tabular-nums"
                />
              </div>
            </Field>
            )}
          </FormSection>

          <FormSection title="Asignación" description="Vehículo y chofer. Avisa si tienen documentación vencida.">
            <AsignacionViaje
              vehiculos={vehiculos}
              vehiculoIdInicial={viaje?.vehiculoId ?? null}
              empleadoIdInicial={viaje?.empleadoId ?? null}
            />
          </FormSection>

          {/* Contenedor / puerto */}
          <FormSection title="Contenedor / puerto">
            <TextField label="Nro. contenedor" name="contenedorNum" placeholder="Número de contenedor" defaultValue={viaje?.contenedorNum ?? ""} />
            <TextField label="Tipo contenedor" name="tipoContenedor" placeholder="Tipo de contenedor" list="tipos-contenedor" defaultValue={viaje?.tipoContenedor ?? ""} />
            <TextField label="Booking" name="booking" defaultValue={viaje?.booking ?? ""} />
            <TextField label="Armador" name="armador" placeholder="Armador" list="armadores" defaultValue={viaje?.armador ?? ""} />
            <TextField label="Buque" name="buque" placeholder="Buque" defaultValue={viaje?.buque ?? ""} />
            <TextField label="Viaje (voyage)" name="voyageNum" placeholder="Número de viaje del buque" defaultValue={viaje?.voyageNum ?? ""} />
            <datalist id="tipos-contenedor">
              {TIPOS_CONTENEDOR.map((t) => <option key={t} value={t} />)}
            </datalist>
            <datalist id="armadores">
              {ARMADORES.map((a) => <option key={a} value={a} />)}
            </datalist>
          </FormSection>

          {/* Notas */}
          <FormSection title="Notas" columns={1}>
            <Field label="Notas internas">
              <Textarea
                name="notas"
                rows={3}
                defaultValue={viaje?.notas ?? ""}
                placeholder="Observaciones, instrucciones especiales..."
              />
            </Field>
          </FormSection>

          {error && <FormMessage className="mt-4">{error}</FormMessage>}

          <FormActions>
            <ActionButton type="submit" size="md" disabled={loading}>
              {loading ? "Guardando..." : isEdit ? "Guardar cambios" : "Registrar viaje"}
            </ActionButton>
            <ActionButton variant="secondary" size="md" onClick={() => router.back()}>
              Cancelar
            </ActionButton>
          </FormActions>
        </Panel>
      </form>

      {/* Facturas — solo en modo edición */}
      {isEdit && verPrecios && (
        <Panel>
          <PanelHeader
            title="Facturas vinculadas"
            action={
              totalFacturado > 0 ? (
                <span className="text-xs font-semibold tabular-nums text-navy-light">
                  Total: ${totalFacturado.toLocaleString("es-AR", { maximumFractionDigits: 2 })}
                </span>
              ) : undefined
            }
          />

          {/* Vinculadas */}
          {vinculadas.length > 0 ? (
            <ul className="mb-4 divide-y divide-navy/5">
              {vinculadas.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="flex items-center gap-2">
                    <Pill tone="navy">{f.tipo}</Pill>
                    <span className="font-mono text-xs text-acero">{f.puntoVenta}-{f.numero}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold tabular-nums text-navy">
                      ${f.total.toLocaleString("es-AR", { maximumFractionDigits: 2 })}
                    </span>
                    {/* Las que cubren este viaje por el puente FacturaViaje (cabecera en otro viaje) no se desvinculan desde acá. */}
                    {f.viajeId === viaje?.id && (
                      <ActionButton variant="danger" onClick={() => unlinkFactura(f.id)}>
                        Desvincular
                      </ActionButton>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-4 text-sm text-acero">Sin facturas vinculadas.</p>
          )}

          {/* Vincular nueva */}
          {disponibles.length > 0 ? (
            <div className="flex flex-col gap-2 border-t border-navy/6 pt-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <Select value={linkingId} onChange={(e) => setLinkingId(e.target.value)} aria-label="Factura para vincular">
                  <option value="">— Elegir factura para vincular —</option>
                  {disponibles.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.tipo} {f.puntoVenta}-{f.numero} · ${f.total.toLocaleString("es-AR", { maximumFractionDigits: 2 })}
                    </option>
                  ))}
                </Select>
              </div>
              <ActionButton variant="dark" size="md" onClick={linkFactura} disabled={!linkingId || linking}>
                {linking ? "..." : "Vincular"}
              </ActionButton>
            </div>
          ) : (
            <p className="border-t border-navy/6 pt-4 text-sm text-acero">
              No hay facturas sin viaje disponibles.{" "}
              <Link href="/admin/facturas" className="font-medium text-navy-light hover:underline">Importar facturas →</Link>
            </p>
          )}
        </Panel>
      )}
    </div>
  );
}

function TextField({ label, name, required, placeholder, type = "text", defaultValue, list }: {
  label: string; name: string; required?: boolean;
  placeholder?: string; type?: string; defaultValue?: string; list?: string;
}) {
  return (
    <Field label={label} required={required}>
      <Input
        name={name} type={type} required={required} placeholder={placeholder} defaultValue={defaultValue} list={list}
        inputMode={type === "number" ? "decimal" : undefined}
        step={type === "number" ? "any" : undefined}
      />
    </Field>
  );
}

function ProvinciasSelect({ label, name, required, defaultValue }: {
  label: string; name: string; required?: boolean; defaultValue: string;
}) {
  return (
    <Field label={label} required={required}>
      <Select name={name} required={required} defaultValue={defaultValue}>
        <option value="" disabled>Seleccioná provincia</option>
        {PROVINCIAS.map((p) =>
          p.startsWith("—") ? (
            <option key={p} value="" disabled>{p}</option>
          ) : (
            <option key={p} value={p}>{p}</option>
          )
        )}
      </Select>
    </Field>
  );
}

function SelectField({ label, name, required, defaultValue, options }: {
  label: string; name: string; required?: boolean; defaultValue: string;
  options: { value: string; label: string }[];
}) {
  return (
    <Field label={label} required={required}>
      <Select name={name} required={required} defaultValue={defaultValue}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </Select>
    </Field>
  );
}
