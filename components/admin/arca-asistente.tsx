"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { actionClass } from "@/components/ui/action";
import { FormMessage, Input, Select, Textarea, labelCls } from "@/components/ui/form";
import { cn } from "@/lib/utils";

type Info = { ok: boolean; error?: string; sujeto?: string; emisor?: string; hasta?: string; vencido?: boolean };
type Estado = {
  tieneClave: boolean;
  tieneCsr: boolean;
  certificado: Info | null;
  config: { ambiente: "homologacion" | "produccion"; puntoVenta: number };
  listo: boolean;
};
type Paso = { paso: string; ok: boolean; detalle: string };

const btnOro = actionClass("primary");
const btnAzul = actionClass("dark");
const fecha = (s?: string) => (s ? new Date(s).toLocaleDateString("es-AR") : "—");

/** Asistente para dejar lista la facturación electrónica: clave+CSR → certificado → config → prueba. */
export default function ArcaAsistente({ estado }: { estado: Estado }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState("");
  const [error, setError] = useState("");
  const [pem, setPem] = useState("");
  const [ambiente, setAmbiente] = useState(estado.config.ambiente);
  const [pv, setPv] = useState(String(estado.config.puntoVenta));
  const [prueba, setPrueba] = useState<{ ok: boolean; pasos: Paso[] } | null>(null);

  async function llamar(que: string, url: string, body?: unknown) {
    setOcupado(que);
    setError("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      router.refresh();
      return data;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
      return null;
    } finally {
      setOcupado("");
    }
  }

  async function generar() {
    if (estado.tieneClave && !confirm("Ya hay una clave. Si generás otra, el certificado actual deja de servir y hay que pedir uno nuevo en ARCA. ¿Seguir?")) return;
    await llamar("generar", "/api/arca/csr", { forzar: estado.tieneClave });
  }

  const cert = estado.certificado;
  const paso = !estado.tieneClave ? 1 : !cert?.ok ? 2 : 3;

  return (
    <div className="mt-1 space-y-4">
      <ol>
        {/* Paso 1 */}
        <PasoItem actual={paso} n={1} titulo="Clave y pedido de certificado (CSR)" activo={paso === 1}>
          <p>La clave privada se genera acá y queda cifrada en la base; nunca sale del sistema.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={generar} disabled={!!ocupado} className={estado.tieneClave ? btnAzul : btnOro}>
              {ocupado === "generar" ? "Generando…" : estado.tieneClave ? "Regenerar clave y CSR" : "Generar clave y CSR"}
            </button>
            {estado.tieneCsr && (
              <a href="/api/arca/csr" className={btnOro}>
                Descargar CSR
              </a>
            )}
          </div>
          {estado.tieneCsr && !cert?.ok && (
            <ol className="mt-3 list-decimal space-y-1 rounded-lg bg-blanco py-2.5 pr-3 pl-7">
              <li>
                Homologación (pruebas): entrá a ARCA con clave fiscal → <b>WSASS – Autogestión Certificados Homologación</b> →
                “Nuevo certificado”, pegá el CSR y después “Crear autorización a servicio” para <b>wsfe</b>.
              </li>
              <li>
                Producción: <b>Administración de Certificados Digitales</b> → agregar alias “oroblanco”, subir el CSR; y en{" "}
                <b>Administrador de Relaciones de Clave Fiscal</b> → nueva relación → servicio <b>Facturación Electrónica (wsfe)</b> con ese certificado.
              </li>
              <li>Descargá el certificado (.crt) que te da ARCA y pegalo abajo.</li>
            </ol>
          )}
        </PasoItem>

        {/* Paso 2 */}
        {estado.tieneClave && (
          <PasoItem actual={paso} n={2} titulo="Certificado de ARCA" activo={paso === 2}>
            {cert?.ok ? (
              <p>
                <span className={cert.vencido ? "font-semibold text-red-600" : "font-semibold text-green-700"}>
                  {cert.vencido ? "Vencido" : "Válido"} hasta {fecha(cert.hasta)}
                </span>{" "}
                · {cert.sujeto} · emitido por {cert.emisor}
              </p>
            ) : (
              cert?.error && <p className="text-red-600">{cert.error}</p>
            )}
            <Textarea
              value={pem}
              onChange={(e) => setPem(e.target.value)}
              rows={3}
              placeholder="-----BEGIN CERTIFICATE-----"
              aria-label="Certificado PEM"
              className="mt-2 font-mono text-[11px] sm:text-[11px]"
            />
            <button
              onClick={async () => (await llamar("cert", "/api/arca/certificado", { pem })) && setPem("")}
              disabled={!pem.trim() || !!ocupado}
              className={`${btnOro} mt-2`}
            >
              {ocupado === "cert" ? "Validando…" : cert?.ok ? "Reemplazar certificado" : "Guardar certificado"}
            </button>
          </PasoItem>
        )}

        {/* Paso 3 */}
        <PasoItem actual={paso} n={3} titulo="Ambiente y punto de venta" activo={paso === 3}>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <span className={cn(labelCls, "mb-1 block")}>Ambiente</span>
              <Select
                value={ambiente}
                onChange={(e) => setAmbiente(e.target.value as Estado["config"]["ambiente"])}
                aria-label="Ambiente"
              >
                <option value="homologacion">Homologación (pruebas, sin validez fiscal)</option>
                <option value="produccion">Producción (facturas reales)</option>
              </Select>
            </div>
            <label className="flex flex-col gap-1">
              <span className={labelCls}>PV</span>
              <Input
                value={pv}
                onChange={(e) => setPv(e.target.value.replace(/\D/g, ""))}
                className="w-full sm:w-24"
                inputMode="numeric"
              />
            </label>
            <button
              onClick={() => {
                if (ambiente === "produccion" && estado.config.ambiente !== "produccion" &&
                  !confirm("En producción las facturas emitidas son reales y tienen validez fiscal. ¿Cambiar a producción?")) return;
                void llamar("config", "/api/arca/config", { ambiente, puntoVenta: Number(pv) });
              }}
              disabled={!!ocupado}
              className={cn(btnAzul, "h-11 sm:h-10")}
            >
              {ocupado === "config" ? "Guardando…" : "Guardar"}
            </button>
          </div>
          <p className="mt-1.5">El punto de venta tiene que estar dado de alta en ARCA como “Web Services”.</p>
        </PasoItem>

        {/* Paso 4 */}
        <PasoItem actual={paso} n={4} titulo="Probar conexión" activo={false}>
          <button
            onClick={async () => setPrueba(await llamar("probar", "/api/arca/probar"))}
            disabled={!estado.listo || !!ocupado}
            className={`${btnOro} mt-1`}
          >
            {ocupado === "probar" ? "Probando…" : "Probar conexión con ARCA"}
          </button>
          {prueba && (
            <ul className="mt-2 space-y-1">
              {prueba.pasos.map((p) => (
                <li key={p.paso} className={cn("flex items-start gap-1.5", p.ok ? "text-green-700" : "text-red-600")}>
                  {p.ok ? <Check className="mt-px size-3.5 shrink-0" aria-hidden /> : <X className="mt-px size-3.5 shrink-0" aria-hidden />}
                  <span>{p.paso}: {p.detalle}</span>
                </li>
              ))}
            </ul>
          )}
        </PasoItem>
      </ol>

      {error && <FormMessage>{error}</FormMessage>}
    </div>
  );
}

function PasoItem({
  n,
  actual,
  titulo,
  activo,
  children,
}: {
  n: number;
  actual: number;
  titulo: string;
  activo: boolean;
  children: React.ReactNode;
}) {
  const hecho = n < actual && n < 3;
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
          activo ? "bg-oro text-navy" : hecho ? "bg-navy text-oro" : "bg-navy/8 text-acero"
        )}
        aria-hidden
      >
        {hecho ? <Check className="size-3.5" /> : n}
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="font-heading text-sm font-semibold text-navy">{titulo}</p>
        <div className="mt-1 text-xs text-acero">{children}</div>
      </div>
    </li>
  );
}
