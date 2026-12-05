"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, LoaderCircle, Mic, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDictado } from "@/lib/hooks/useDictado";
import { AvisoDictado, ControlesDictado, textoEstadoDictado } from "@/components/admin/dictado";
import { NO_ENTENDI, SUGERENCIAS, type Respuesta } from "@/lib/consulta";
import { Panel } from "@/components/ui/panel";
import { ActionLink } from "@/components/ui/action";
import { FormMessage, Input } from "@/components/ui/form";

type Resultado = { pregunta: string; respuesta: Respuesta | null; aviso: string | null };

export default function Preguntar() {
  const [pregunta, setPregunta] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const dictado = useDictado();
  const { soportaVoz, estado: estadoMic, activo: micActivo, parcial } = dictado;

  async function preguntar(t: string) {
    const limpio = t.trim();
    if (!limpio || cargando) return;
    setPregunta(limpio);
    setCargando(true);
    setError("");
    try {
      const res = await fetch("/api/consulta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pregunta: limpio }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo consultar");
      setResultado({ pregunta: limpio, respuesta: data.respuesta ?? null, aviso: data.aviso ?? null });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo consultar");
    } finally {
      setCargando(false);
    }
  }

  function dictar() {
    if (!micActivo) setError("");
    dictado.alternar({
      base: "",
      onTexto: setPregunta,
      onFin: (t) => {
        if (t) void preguntar(t);
      },
    });
  }

  const r = resultado?.respuesta;

  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void preguntar(pregunta);
        }}
      >
        <Input
          value={estadoMic === "escuchando" ? parcial || pregunta : pregunta}
          onChange={(e) => setPregunta(e.target.value)}
          placeholder={textoEstadoDictado(estadoMic, "", "Escribí o dictá tu pregunta")}
          aria-label="Pregunta"
          maxLength={500}
          enterKeyHint="search"
          className="h-12 flex-1 text-base"
        />
        {soportaVoz && (
          <button
            type="button"
            onClick={dictar}
            disabled={cargando}
            aria-pressed={micActivo}
            aria-label={micActivo ? "Apagar el micrófono" : "Preguntar por voz"}
            className={cn(
              "relative flex size-12 shrink-0 items-center justify-center rounded-full transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-oro/40 disabled:opacity-50",
              estadoMic === "escuchando"
                ? "bg-red-500 text-white"
                : estadoMic === "pidiendo"
                  ? "bg-oro/60 text-navy"
                  : "bg-oro text-navy hover:bg-oro-light active:scale-95"
            )}
          >
            {estadoMic === "escuchando" && <span className="absolute inset-0 animate-ping rounded-full bg-red-400/40" aria-hidden />}
            {estadoMic === "pidiendo" ? (
              <LoaderCircle className="relative size-6 animate-spin" aria-hidden />
            ) : (
              <Mic className="relative size-6" aria-hidden />
            )}
          </button>
        )}
        <button
          type="submit"
          disabled={!pregunta.trim() || cargando || micActivo}
          aria-label="Preguntar"
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-navy text-white transition-colors hover:bg-navy-light disabled:opacity-50"
        >
          {cargando ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Search className="size-5" aria-hidden />}
        </button>
      </form>

      {micActivo && (
        <div className="space-y-2">
          <p className="text-sm text-acero" aria-live="polite">
            {textoEstadoDictado(estadoMic, parcial, "")}
          </p>
          <ControlesDictado estado={estadoMic} onDetener={dictado.detener} onCancelar={dictado.cancelar} />
        </div>
      )}
      <AvisoDictado error={dictado.error} onCerrar={dictado.limpiarError} />
      {error && <FormMessage>{error}</FormMessage>}

      {resultado && (
        <Panel aria-live="polite" className="space-y-3">
          <p className="text-sm text-acero">«{resultado.pregunta}»</p>
          {r ? (
            <>
              <div>
                <h2 className="font-heading text-xl font-bold text-navy">{r.titulo}</h2>
                <p className="mt-1 text-base text-navy">{r.texto}</p>
              </div>
              {r.lineas.length > 0 && (
                <ul className="divide-y divide-navy/8 rounded-lg border border-navy/8">
                  {r.lineas.map((l, i) => {
                    const contenido = (
                      <>
                        <span className="min-w-0 flex-1 truncate">{l.label}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-navy">{l.valor}</span>
                      </>
                    );
                    return (
                      <li key={i}>
                        {l.href ? (
                          <Link href={l.href} className="flex items-center gap-3 px-3 py-2.5 text-sm text-navy-light hover:bg-blanco">
                            {contenido}
                          </Link>
                        ) : (
                          <div className="flex items-center gap-3 px-3 py-2.5 text-sm text-navy-light">{contenido}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <ActionLink href={r.href} variant="dark" size="md" className="h-11 w-full">
                {r.hrefLabel} <ArrowRight aria-hidden />
              </ActionLink>
            </>
          ) : (
            <p className="text-base text-navy">{NO_ENTENDI}</p>
          )}
          {resultado.aviso && <p className="text-xs text-acero">{resultado.aviso}</p>}
        </Panel>
      )}

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-acero">Probá con</p>
        <div className="flex flex-wrap gap-2">
          {SUGERENCIAS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={cargando}
              onClick={() => void preguntar(s)}
              className="rounded-full border border-navy/12 bg-white px-3 py-1.5 text-sm text-navy-light transition-colors hover:border-oro hover:text-navy active:scale-95 disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
