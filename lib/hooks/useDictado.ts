"use client";

// Dictado por voz con la Web Speech API (es-AR). Compartido por "Nuevo viaje por voz"
// (components/admin/viaje-rapido.tsx) y el asistente de consulta (/admin/preguntar).
//
// Flujo: pedir permiso de micrófono de verdad (getUserMedia, y se suelta el stream enseguida) →
// arrancar el reconocedor → recién en `onstart` el estado pasa a "escuchando" (nunca se dice
// "te escucho" si no está escuchando). Corta solo por silencio; `detener()` usa lo dictado y
// `cancelar()` lo descarta. Todo se libera al desmontar o al salir de la página.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// La API no está en todos los navegadores ni en los tipos de TS.
type ResultadoVoz = { isFinal: boolean; 0: { transcript: string } };
type Reconocedor = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ResultadoVoz> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type CtorReconocedor = new () => Reconocedor;

function ctorVoz(): CtorReconocedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: CtorReconocedor; webkitSpeechRecognition?: CtorReconocedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
const sinSuscripcion = () => () => {};

export type Plataforma = "ios" | "android" | "escritorio";
export function plataforma(): Plataforma {
  if (typeof navigator === "undefined") return "escritorio";
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "escritorio";
}
function appInstalada(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

export type TipoErrorDictado = "permiso" | "no-soportado" | "sin-conexion" | "sin-microfono" | "silencio" | "reconocedor";
export type ErrorDictado = { tipo: TipoErrorDictado; mensaje: string; ayuda?: string };

const AYUDA_PERMISO: Record<Plataforma, string> = {
  ios: "En el iPhone: Ajustes → Safari → Micrófono → Permitir (si usás la app instalada o Chrome, Ajustes → esa app → Micrófono). También podés tocar «aA» en la barra de direcciones → Ajustes del sitio web → Micrófono. Después recargá la página.",
  android: "En Chrome: tocá el candado (o el ícono ⓘ) junto a la dirección → Permisos → Micrófono → Permitir. Después recargá la página.",
  escritorio: "Hacé clic en el candado junto a la dirección → Micrófono → Permitir, y recargá la página.",
};
const AYUDA_ESCRIBIR = "Escribilo en el cuadro o usá el micrófono del teclado del celular.";

export function errorDictado(tipo: TipoErrorDictado): ErrorDictado {
  const p = plataforma();
  switch (tipo) {
    case "permiso":
      return { tipo, mensaje: "El micrófono está bloqueado para esta página.", ayuda: AYUDA_PERMISO[p] };
    case "no-soportado":
      return {
        tipo,
        mensaje:
          p === "ios" && appInstalada()
            ? "En la app instalada del iPhone no se puede dictar acá."
            : p === "ios"
              ? "El dictado no está disponible (revisá que el Dictado esté activado en Ajustes → General → Teclado)."
              : "Este navegador no permite dictar acá.",
        ayuda: AYUDA_ESCRIBIR,
      };
    case "sin-conexion":
      return { tipo, mensaje: "Sin conexión: el dictado necesita internet.", ayuda: AYUDA_ESCRIBIR };
    case "sin-microfono":
      return { tipo, mensaje: "No se encontró el micrófono o lo está usando otra app.", ayuda: AYUDA_ESCRIBIR };
    case "silencio":
      return { tipo, mensaje: "No escuché nada. Tocá el micrófono y hablá." };
    default:
      return { tipo, mensaje: "No se pudo escuchar. Probá de nuevo o escribilo." };
  }
}

export type EstadoDictado = "inactivo" | "pidiendo" | "escuchando";

export type OpcionesDictado = {
  /** Texto ya escrito: lo dictado se agrega a continuación. */
  base: string;
  /** Cada vez que cambia lo dictado (confirmado), con el texto acumulado. */
  onTexto: (texto: string) => void;
  /** Al terminar de escuchar (por silencio o por "Detener"), con el texto acumulado. No se llama si se cancela. */
  onFin?: (texto: string) => void;
};

/** Sin resultados nuevos durante este tiempo, corta solo (además del corte propio del navegador). */
const SILENCIO_MS = 3500;
/** Si el reconocedor no arranca en este tiempo, se da por fallado. */
const ARRANQUE_MS = 6000;

export function useDictado() {
  const [estado, setEstado] = useState<EstadoDictado>("inactivo");
  const [parcial, setParcial] = useState("");
  const [error, setError] = useState<ErrorDictado | null>(null);
  const soportaVoz = useSyncExternalStore(sinSuscripcion, () => !!ctorVoz(), () => false);

  const reconocedor = useRef<Reconocedor | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const permisoOk = useRef(false);
  const sesion = useRef(0); // invalida pasos asincrónicos de un intento anterior
  const cancelado = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opciones = useRef<OpcionesDictado | null>(null);

  const limpiarTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const soltarStream = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };

  /** Corta todo sin disparar onFin (cancelar / salir de la página). */
  const abortarTodo = useCallback(() => {
    sesion.current++;
    cancelado.current = true;
    limpiarTimer();
    soltarStream();
    const r = reconocedor.current;
    reconocedor.current = null;
    if (r) {
      r.onstart = r.onresult = r.onerror = r.onend = null;
      try {
        r.abort();
      } catch {}
    }
    setEstado("inactivo");
    setParcial("");
  }, []);

  // Liberar al desmontar y al salir de la página (cambio de pestaña, app al fondo).
  useEffect(() => {
    const alOcultar = () => {
      if (document.visibilityState === "hidden") abortarTodo();
    };
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", abortarTodo);
    return () => {
      document.removeEventListener("visibilitychange", alOcultar);
      window.removeEventListener("pagehide", abortarTodo);
      abortarTodo();
    };
  }, [abortarTodo]);

  async function pedirPermiso(): Promise<TipoErrorDictado | null> {
    if (permisoOk.current) return null;
    try {
      const st = await navigator.permissions?.query({ name: "microphone" as PermissionName });
      if (st?.state === "denied") return "permiso";
      if (st?.state === "granted") {
        permisoOk.current = true;
        return null;
      }
    } catch {
      // Navegadores que no conocen el permiso "microphone": se pregunta con getUserMedia.
    }
    if (!navigator.mediaDevices?.getUserMedia) return null; // que el reconocedor pida el permiso
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      permisoOk.current = true;
      return null;
    } catch (e) {
      const nombre = e instanceof DOMException ? e.name : "";
      if (nombre === "NotAllowedError" || nombre === "SecurityError") return "permiso";
      if (nombre === "NotFoundError" || nombre === "NotReadableError" || nombre === "OverconstrainedError") return "sin-microfono";
      return "reconocedor";
    } finally {
      // Solo hacía falta para el permiso: el reconocedor abre el micrófono por su cuenta.
      soltarStream();
    }
  }

  async function empezar({ base, onTexto, onFin }: OpcionesDictado) {
    if (reconocedor.current || estado !== "inactivo") return;
    setError(null);
    const Ctor = ctorVoz();
    if (!Ctor) return setError(errorDictado("no-soportado"));
    if (typeof navigator !== "undefined" && navigator.onLine === false) return setError(errorDictado("sin-conexion"));

    const mia = ++sesion.current;
    cancelado.current = false;
    opciones.current = { base, onTexto, onFin };
    setEstado("pidiendo");
    const fallaPermiso = await pedirPermiso();
    if (mia !== sesion.current) return; // se canceló mientras pedía permiso
    if (fallaPermiso) {
      setEstado("inactivo");
      return setError(errorDictado(fallaPermiso));
    }

    const r = new Ctor();
    r.lang = "es-AR";
    r.interimResults = true;
    r.continuous = false; // el navegador corta solo al hacer silencio
    const inicial = base.trim();
    let confirmado = "";
    let pendiente = "";
    let hubo = false;
    let fallo: TipoErrorDictado | null = null;
    const junto = (...p: string[]) => p.filter(Boolean).join(" ").trim();
    const armarSilencio = () => {
      limpiarTimer();
      timer.current = setTimeout(() => reconocedor.current === r && r.stop(), SILENCIO_MS);
    };

    r.onstart = () => {
      if (mia !== sesion.current) return;
      setEstado("escuchando");
      armarSilencio();
    };
    r.onresult = (e) => {
      hubo = true;
      // Se rearma todo desde 0: más robusto con los distintos motores (iOS repite resultados).
      let fin = "";
      let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) fin = junto(fin, res[0].transcript);
        else interim = junto(interim, res[0].transcript);
      }
      confirmado = fin;
      pendiente = interim;
      onTexto(junto(inicial, confirmado));
      setParcial(interim);
      armarSilencio();
    };
    r.onerror = (e) => {
      if (e.error === "aborted") return;
      if (e.error === "no-speech") fallo = "silencio";
      else if (e.error === "not-allowed") fallo = permisoOk.current ? "no-soportado" : "permiso";
      else if (e.error === "service-not-allowed" || e.error === "language-not-supported") fallo = "no-soportado";
      else if (e.error === "network") fallo = "sin-conexion";
      else if (e.error === "audio-capture") fallo = "sin-microfono";
      else fallo = "reconocedor";
    };
    r.onend = () => {
      if (reconocedor.current !== r) return;
      reconocedor.current = null;
      limpiarTimer();
      setEstado("inactivo");
      setParcial("");
      if (cancelado.current) return;
      // "Detener" con una frase a medio confirmar: se usa igual.
      const texto = junto(inicial, confirmado, pendiente);
      if (pendiente) onTexto(texto);
      if (fallo && !(fallo === "silencio" && hubo)) setError(errorDictado(fallo));
      onFin?.(hubo ? texto : "");
    };

    reconocedor.current = r;
    timer.current = setTimeout(() => {
      if (reconocedor.current !== r || mia !== sesion.current) return;
      abortarTodo();
      setError(errorDictado("reconocedor"));
    }, ARRANQUE_MS);
    try {
      r.start();
    } catch {
      abortarTodo();
      setError(errorDictado("reconocedor"));
    }
  }

  /** Deja de escuchar y usa lo dictado (dispara onFin). */
  function detener() {
    const r = reconocedor.current;
    if (estado === "pidiendo" || !r) return abortarTodo();
    limpiarTimer();
    r.stop();
  }

  /** Deja de escuchar y descarta lo dictado: vuelve al texto que había antes de dictar. */
  function cancelar() {
    const op = opciones.current;
    abortarTodo();
    if (op) op.onTexto(op.base);
  }

  /** El botón del micrófono: si está apagado arranca; si está escuchando (o pidiendo permiso), corta. */
  function alternar(op: OpcionesDictado) {
    if (estado === "inactivo" && !reconocedor.current) void empezar(op);
    else detener();
  }

  return {
    soportaVoz,
    estado,
    escuchando: estado === "escuchando",
    activo: estado !== "inactivo",
    parcial,
    error,
    limpiarError: () => setError(null),
    empezar,
    detener,
    cancelar,
    alternar,
  };
}
