"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Info = { ok: boolean; error?: string; sujeto?: string; emisor?: string; hasta?: string; vencido?: boolean };
type Estado = {
  tieneClave: boolean;
  tieneCsr: boolean;
  certificado: Info | null;
  config: { ambiente: "homologacion" | "produccion"; puntoVenta: number };
  listo: boolean;
};
type Paso = { paso: string; ok: boolean; detalle: string };

const btn = "text-xs font-semibold px-4 py-2 rounded transition-colors disabled:opacity-50";
const btnOro = `${btn} bg-[#C9A84C] text-[#0F1A2E] hover:bg-[#E8C96A]`;
const btnAzul = `${btn} bg-[#1E3A5F] text-white hover:bg-[#0F1A2E]`;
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
    <div className="mt-3 space-y-4 text-xs text-[#4A5568]">
      {/* Paso 1 */}
      <div className={paso === 1 ? "" : "opacity-80"}>
        <p className="font-semibold text-[#0F1A2E]">1. Clave y pedido de certificado (CSR)</p>
        <p className="mt-1">
          La clave privada se genera acá y queda cifrada en la base; nunca sale del sistema.
        </p>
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
          <ol className="mt-2 list-decimal pl-5 space-y-0.5">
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
      </div>

      {/* Paso 2 */}
      {estado.tieneClave && (
        <div className={paso === 2 ? "" : "opacity-80"}>
          <p className="font-semibold text-[#0F1A2E]">2. Certificado de ARCA</p>
          {cert?.ok ? (
            <p className="mt-1">
              <span className={cert.vencido ? "text-red-600" : "text-green-700"}>
                {cert.vencido ? "Vencido" : "Válido"} hasta {fecha(cert.hasta)}
              </span>{" "}
              · {cert.sujeto} · emitido por {cert.emisor}
            </p>
          ) : (
            cert?.error && <p className="mt-1 text-red-600">{cert.error}</p>
          )}
          <textarea
            value={pem}
            onChange={(e) => setPem(e.target.value)}
            rows={3}
            placeholder="-----BEGIN CERTIFICATE-----"
            className="mt-2 w-full border border-gray-200 rounded px-3 py-2 font-mono text-[11px] focus:outline-none focus:border-[#C9A84C]"
          />
          <button
            onClick={async () => (await llamar("cert", "/api/arca/certificado", { pem })) && setPem("")}
            disabled={!pem.trim() || !!ocupado}
            className={`${btnOro} mt-2`}
          >
            {ocupado === "cert" ? "Validando…" : cert?.ok ? "Reemplazar certificado" : "Guardar certificado"}
          </button>
        </div>
      )}

      {/* Paso 3 */}
      <div>
        <p className="font-semibold text-[#0F1A2E]">3. Ambiente y punto de venta</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            value={ambiente}
            onChange={(e) => setAmbiente(e.target.value as Estado["config"]["ambiente"])}
            className="border border-gray-200 rounded px-2 py-1.5 bg-white"
          >
            <option value="homologacion">Homologación (pruebas, sin validez fiscal)</option>
            <option value="produccion">Producción (facturas reales)</option>
          </select>
          <label className="flex items-center gap-1">
            PV
            <input
              value={pv}
              onChange={(e) => setPv(e.target.value.replace(/\D/g, ""))}
              className="w-20 border border-gray-200 rounded px-2 py-1.5"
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
            className={btnAzul}
          >
            {ocupado === "config" ? "Guardando…" : "Guardar"}
          </button>
        </div>
        <p className="mt-1">El punto de venta tiene que estar dado de alta en ARCA como “Web Services”.</p>
      </div>

      {/* Paso 4 */}
      <div>
        <p className="font-semibold text-[#0F1A2E]">4. Probar conexión</p>
        <button
          onClick={async () => setPrueba(await llamar("probar", "/api/arca/probar"))}
          disabled={!estado.listo || !!ocupado}
          className={`${btnOro} mt-2`}
        >
          {ocupado === "probar" ? "Probando…" : "Probar conexión con ARCA"}
        </button>
        {prueba && (
          <ul className="mt-2 space-y-0.5">
            {prueba.pasos.map((p) => (
              <li key={p.paso} className={p.ok ? "text-green-700" : "text-red-600"}>
                {p.ok ? "✓" : "✗"} {p.paso}: {p.detalle}
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}
