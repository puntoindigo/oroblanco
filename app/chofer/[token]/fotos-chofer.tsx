"use client";

import { useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, FileText, Loader2, Scale } from "lucide-react";
import { achicarFoto } from "@/lib/imagen-cliente";

const MOVIMIENTOS: Record<string, string> = {
  ENTREGA_LLENO: "Entrega lleno",
  RECEPCION_LLENO: "Recepción lleno",
  ENTREGA_VACIO: "Entrega vacío",
  RECEPCION_VACIO: "Recepción vacío",
  OTRO: "Otro",
};

/**
 * Botones del chofer para mandar la foto del EIR y del ticket de pesada de un viaje. `token` es el
 * trackingToken del viaje (lo usan el link /chofer/[token] y la app del celular /celular).
 */
export default function FotosChofer({ token }: { token: string }) {
  // ── EIR ──
  const [subiendo, setSubiendo] = useState(false);
  const [resultadoEir, setResultadoEir] = useState("");
  const [errorEir, setErrorEir] = useState("");

  async function subirEir(file: File | undefined) {
    if (!file) return;
    setSubiendo(true);
    setResultadoEir("");
    setErrorEir("");
    try {
      const blob = await achicarFoto(file);
      const fd = new FormData();
      fd.append("foto", blob, "eir.jpg");
      const res = await fetch("/api/eir/ocr", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo subir la foto");
      const eir = data.eir as { contenedorNum?: string | null; movimiento?: string | null } | undefined;
      if (data.ocrOk && eir?.contenedorNum) {
        setResultadoEir(
          `Recibido. Contenedor ${eir.contenedorNum}${eir.movimiento ? ` · ${MOVIMIENTOS[eir.movimiento] ?? eir.movimiento}` : ""}`
        );
      } else {
        setResultadoEir("Recibido. Lo revisa la oficina.");
      }
    } catch (e) {
      setErrorEir(e instanceof Error ? e.message : "No se pudo subir la foto");
    } finally {
      setSubiendo(false);
    }
  }

  // ── Ticket de pesada ──
  const [subiendoPesada, setSubiendoPesada] = useState(false);
  const [resultadoPesada, setResultadoPesada] = useState("");
  const [errorPesada, setErrorPesada] = useState("");

  async function subirPesada(file: File | undefined) {
    if (!file) return;
    setSubiendoPesada(true);
    setResultadoPesada("");
    setErrorPesada("");
    try {
      const fd = new FormData();
      fd.append("foto", await achicarFoto(file), "pesada.jpg");
      const res = await fetch("/api/pesadas/ocr", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo subir la foto");
      const p = data.pesada as { pesoBruto?: number | null; pesoNeto?: number | null } | undefined;
      const peso = p?.pesoNeto ?? p?.pesoBruto;
      setResultadoPesada(
        data.ocrOk && peso != null
          ? `Recibido. ${peso.toLocaleString("es-AR")} kg ${p?.pesoNeto != null ? "neto" : "bruto"}`
          : "Recibido. Lo revisa la oficina."
      );
    } catch (e) {
      setErrorPesada(e instanceof Error ? e.message : "No se pudo subir la foto");
    } finally {
      setSubiendoPesada(false);
    }
  }

  const btnFoto = (ocupado: boolean) =>
    `flex w-full min-h-16 items-center justify-center gap-3 rounded-2xl px-4 text-lg font-bold cursor-pointer select-none transition-transform active:scale-[0.98] focus-within:ring-4 focus-within:ring-[#C9A84C]/50 ${
      ocupado ? "bg-white/15 text-white/60 cursor-wait" : "bg-white text-[#0F1A2E]"
    }`;

  return (
    <>
      {/* EIR */}
      <section className="rounded-2xl border border-white/10 bg-white/5 p-4">
        <h2 className="mb-1 flex items-center gap-2 text-lg font-bold">
          <FileText className="size-5 text-[#C9A84C]" aria-hidden /> Foto del EIR
        </h2>
        <p className="mb-4 text-sm text-white/60">El papel que te da la terminal. Foto clara, derecha y con buena luz.</p>
        <label className={btnFoto(subiendo)}>
          {subiendo ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <Camera className="size-6" aria-hidden />}
          {subiendo ? "Enviando…" : "Foto del EIR"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={subiendo}
            onChange={(e) => {
              void subirEir(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {resultadoEir && (
          <p role="status" className="mt-3 flex items-start gap-2 text-base text-green-300">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden /> {resultadoEir}
          </p>
        )}
        {errorEir && (
          <p role="alert" className="mt-3 flex items-start gap-2 text-base text-red-300">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /> {errorEir.replace(/\.$/, "")}. Probá de nuevo.
          </p>
        )}
      </section>

      {/* Ticket de pesada */}
      <section className="rounded-2xl border border-white/10 bg-white/5 p-4">
        <h2 className="mb-1 flex items-center gap-2 text-lg font-bold">
          <Scale className="size-5 text-[#C9A84C]" aria-hidden /> Ticket de pesada
        </h2>
        <p className="mb-4 text-sm text-white/60">El ticket de la balanza. Que se lean bien los kilos.</p>
        <label className={btnFoto(subiendoPesada)}>
          {subiendoPesada ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <Camera className="size-6" aria-hidden />}
          {subiendoPesada ? "Enviando…" : "Ticket de pesada"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={subiendoPesada}
            onChange={(e) => {
              void subirPesada(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {resultadoPesada && (
          <p role="status" className="mt-3 flex items-start gap-2 text-base text-green-300">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden /> {resultadoPesada}
          </p>
        )}
        {errorPesada && (
          <p role="alert" className="mt-3 flex items-start gap-2 text-base text-red-300">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /> {errorPesada.replace(/\.$/, "")}. Probá de nuevo.
          </p>
        )}
      </section>
    </>
  );
}
