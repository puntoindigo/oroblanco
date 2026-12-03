"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-[#4A5568] uppercase tracking-wider">Factura electrónica (ARCA)</p>
        {!vista && (
          <button
            onClick={() => pedir(false)}
            disabled={cargando}
            className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-4 py-2 rounded hover:bg-[#E8C96A] transition-colors disabled:opacity-50"
          >
            {cargando ? "Preparando…" : "Facturar viaje"}
          </button>
        )}
      </div>

      {resultado && (
        <p className="mt-3 text-sm text-green-700">
          ✓ Emitida {resultado.tipo} {resultado.puntoVenta}-{resultado.numero} · CAE {resultado.cae}
        </p>
      )}

      {vista && (
        <div className="mt-4 text-sm space-y-3">
          {vista.ambiente === "produccion" ? (
            <p className="text-xs font-semibold text-red-700 bg-red-50 rounded px-3 py-2">
              PRODUCCIÓN: la factura es real y tiene validez fiscal.
            </p>
          ) : (
            <p className="text-xs text-amber-800 bg-amber-50 rounded px-3 py-2">
              Homologación: comprobante de prueba, sin validez fiscal.
            </p>
          )}
          {vista.yaFacturado.length > 0 && (
            <p className="text-xs text-amber-800">
              Ya facturado: {vista.yaFacturado.map((f) => `${f.tipo} ${f.puntoVenta}-${f.numero}`).join(", ")}
            </p>
          )}
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
            <span className="text-[#4A5568]">Comprobante</span>
            <span className="font-semibold text-[#0F1A2E]">
              {vista.comprobante.tipo} · PV {vista.puntoVenta}
            </span>
            <span className="text-[#4A5568]">Cliente</span>
            <span className="text-[#0F1A2E]">{vista.receptor.razonSocial}</span>
            <span className="text-[#4A5568]">Documento</span>
            <span className="text-[#0F1A2E]">
              {vista.receptor.docTipo === 80 ? `CUIT ${vista.receptor.docNro}` : "Consumidor final"} ·{" "}
              {CONDICION[vista.receptor.condicion]}
            </span>
            <span className="text-[#4A5568]">Servicio</span>
            <span className="text-[#0F1A2E]">
              {f8(vista.fechas.servDesde)} al {f8(vista.fechas.servHasta)} · vto. pago {f8(vista.fechas.vtoPago)}
            </span>
            <span className="text-[#4A5568]">Neto</span>
            <span className="text-[#0F1A2E]">{pesos(vista.importes.neto)}</span>
            <span className="text-[#4A5568]">IVA 21%</span>
            <span className="text-[#0F1A2E]">{pesos(vista.importes.iva)}</span>
            <span className="text-[#4A5568]">Total</span>
            <span className="font-semibold text-[#0F1A2E]">{pesos(vista.importes.total)}</span>
          </div>
          {vista.errores.length > 0 && (
            <ul className="text-xs text-red-600 list-disc pl-5">
              {vista.errores.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <button
              onClick={confirmar}
              disabled={cargando || vista.errores.length > 0}
              className="text-xs bg-[#1E3A5F] text-white font-semibold px-4 py-2 rounded hover:bg-[#0F1A2E] transition-colors disabled:opacity-50"
            >
              {cargando ? "Emitiendo…" : "Confirmar y emitir"}
            </button>
            <button
              onClick={() => setVista(null)}
              className="text-xs border border-gray-200 text-[#4A5568] px-4 py-2 rounded hover:bg-gray-50"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
    </div>
  );
}
