"use client";

// Dictado por voz con la Web Speech API (es-AR). Compartido por "Nuevo viaje por voz"
// (components/admin/viaje-rapido.tsx) y el asistente de consulta (/admin/preguntar).
import { useRef, useState, useSyncExternalStore } from "react";

// La API no está en todos los navegadores ni en los tipos de TS.
type ResultadoVoz = { isFinal: boolean; 0: { transcript: string } };
type Reconocedor = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ResultadoVoz> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type CtorReconocedor = new () => Reconocedor;

function ctorVoz(): CtorReconocedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: CtorReconocedor; webkitSpeechRecognition?: CtorReconocedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
const sinSuscripcion = () => () => {};

export type OpcionesDictado = {
  /** Texto ya escrito: lo dictado se agrega a continuación. */
  base: string;
  /** Cada vez que se confirma una frase, con el texto acumulado. */
  onTexto: (texto: string) => void;
  /** Al terminar de escuchar, con el texto acumulado (vacío si no se dijo nada). */
  onFin?: (texto: string) => void;
  onError?: (mensaje: string) => void;
};

export function useDictado() {
  const [escuchando, setEscuchando] = useState(false);
  const [parcial, setParcial] = useState("");
  const reconocedor = useRef<Reconocedor | null>(null);
  const soportaVoz = useSyncExternalStore(sinSuscripcion, () => !!ctorVoz(), () => false);

  /** Empieza a escuchar o, si ya está escuchando, corta (y dispara onFin). */
  function alternar({ base, onTexto, onFin, onError }: OpcionesDictado) {
    if (reconocedor.current) {
      reconocedor.current.stop();
      return;
    }
    const Ctor = ctorVoz();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "es-AR";
    r.interimResults = true;
    r.continuous = false;
    let dictado = base.trim();
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) dictado = `${dictado} ${res[0].transcript}`.trim();
        else interim += res[0].transcript;
      }
      onTexto(dictado);
      setParcial(interim);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") onError?.("Sin permiso para usar el micrófono.");
      else if (e.error !== "no-speech" && e.error !== "aborted") onError?.("No se pudo escuchar. Probá de nuevo o escribilo.");
    };
    r.onend = () => {
      setEscuchando(false);
      setParcial("");
      reconocedor.current = null;
      onFin?.(dictado);
    };
    reconocedor.current = r;
    setEscuchando(true);
    r.start();
  }

  return { soportaVoz, escuchando, parcial, alternar };
}
