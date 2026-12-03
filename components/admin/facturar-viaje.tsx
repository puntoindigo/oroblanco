"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText } from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { FormMessage } from "@/components/ui/form";

type Vista = {
  receptor: { razonSocial: string; condicion: string; docTipo: number; docNro: string };
  comprobante: { tipo: string };
  importes: { neto: number; iva: number; total: number };
  fechas: { cbte: string; servDesde: string; servHasta: string; vtoPago: string };
  ambiente: "homologacion" | "produccion";
  puntoVenta: number;
  yaFacturado: { id: string; tipo: string; puntoVenta: string; numero: string; cae: string | null }[];
  errores: string[];
};

const pesos = (n: number) => `$${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const f8 = (s: string) => `${s.slice(6, 8)}/${s.slice(4, 6)}/${s.slice(0, 4)}`;
const CONDICION: Record<string, string> = {
  RI: "Responsable Inscripto",
  MONOTRIBUTO: "Monotributo",
  EXENTO: "Exento",
  CONSUMIDOR_FINAL: "Consumidor final",
};

/** Emitir la factura electrónica de un viaje: vista previa → confirmar → CAE. */
export default function FacturarViaje({ viajeId }: { viajeId: string }) {
  const router = useRouter();
  const [vista, setVista] = useState<Vista | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [resultado, setResultado] = useState<{ tipo: string; puntoVenta: string; numero: string; cae: string } | null>(null);

  async function pedir(confirmar: boolean, forzar = false) {
    setCargando(true);
    setError("");
    try {
      const res = await fetch("/api/arca/facturar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viajeId, confirmar, forzar }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      if (confirmar) {
        setResultado(data.factura);
        setVista(null);
        router.refresh();
      } else {
        setVista(data.vistaPrevia);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setCargando(false);
    }
  }

  function confirmar() {
    if (!vista) return;
    const repetida = vista.yaFacturado.length > 0;
    if (repetida && !confirm("Este viaje YA tiene una factura con CAE. ¿Emitir otra igual?")) return;
    if (
      vista.ambiente === "produccion" &&
      !confirm(
        `Vas a emitir una ${vista.comprobante.tipo} REAL por ${pesos(vista.importes.total)} a ${vista.receptor.razonSocial}. ¿Confirmás?`
      )
    )
      return;
    void pedir(true, repetida);
  }

  const fila = (label: string, valor: React.ReactNode, fuerte = false) => (
    <div className="flex items-baseline justify-between gap-4 py-2 sm:grid sm:grid-cols-[9rem_1fr]">
      <dt className="text-xs text-acero">{label}</dt>
      <dd className={`text-right text-sm sm:text-left ${fuerte ? "font-semibold text-navy" : "text-navy"}`}>{valor}</dd>
    </div>
  );

  return (
    <Panel>
      <PanelHeader
        title="Factura electrónica (ARCA)"
        className="mb-0"
        action={
          !vista ? (
            <ActionButton onClick={() => pedir(false)} disabled={cargando}>
              <FileText aria-hidden />
              {cargando ? "Preparando…" : "Facturar viaje"}
            </ActionButton>
          ) : undefined
        }
      />

      {resultado && (
        <FormMessage tone="success" className="mt-3 flex items-center gap-2">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden />
          Emitida {resultado.tipo} {resultado.puntoVenta}-{resultado.numero} · CAE {resultado.cae}
        </FormMessage>
      )}

      {vista && (
        <div className="mt-4 space-y-3 text-sm">
          {vista.ambiente === "produccion" ? (
            <FormMessage tone="error" className="font-semibold">
              PRODUCCIÓN: la factura es real y tiene validez fiscal.
            </FormMessage>
          ) : (
            <FormMessage tone="warning">
              Homologación: comprobante de prueba, sin validez fiscal.
            </FormMessage>
          )}
          {vista.yaFacturado.length > 0 && (
            <p className="text-xs text-amber-800">
              Ya facturado: {vista.yaFacturado.map((f) => `${f.tipo} ${f.puntoVenta}-${f.numero}`).join(", ")}
            </p>
          )}
          <dl className="divide-y divide-navy/5 rounded-lg border border-navy/8 px-3">
            {fila(
              "Comprobante",
              <span className="inline-flex items-center gap-2">
                <Pill tone="navy">{vista.comprobante.tipo}</Pill> PV {vista.puntoVenta}
              </span>,
              true
            )}
            {fila("Cliente", vista.receptor.razonSocial)}
            {fila(
              "Documento",
              <>
                {vista.receptor.docTipo === 80 ? `CUIT ${vista.receptor.docNro}` : "Consumidor final"} ·{" "}
                {CONDICION[vista.receptor.condicion]}
              </>
            )}
            {fila(
              "Servicio",
              <>
                {f8(vista.fechas.servDesde)} al {f8(vista.fechas.servHasta)} · vto. pago {f8(vista.fechas.vtoPago)}
              </>
            )}
            {fila("Neto", <span className="tabular-nums">{pesos(vista.importes.neto)}</span>)}
            {fila("IVA 21%", <span className="tabular-nums">{pesos(vista.importes.iva)}</span>)}
            {fila("Total", <span className="tabular-nums">{pesos(vista.importes.total)}</span>, true)}
          </dl>
          {vista.errores.length > 0 && (
            <FormMessage>
              <ul className="list-disc pl-5 text-xs">
                {vista.errores.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </FormMessage>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <ActionButton variant="secondary" size="md" onClick={() => setVista(null)}>
              Cancelar
            </ActionButton>
            <ActionButton variant="dark" size="md" onClick={confirmar} disabled={cargando || vista.errores.length > 0}>
              {cargando ? "Emitiendo…" : "Confirmar y emitir"}
            </ActionButton>
          </div>
        </div>
      )}

      {error && <FormMessage className="mt-3">{error}</FormMessage>}
    </Panel>
  );
}
