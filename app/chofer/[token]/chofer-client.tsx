"use client";

import { useEffect, useRef, useState } from "react";
import { Flag, MapPin, Navigation, Square } from "lucide-react";
import FotosChofer from "./fotos-chofer";
import { formatNumeroViaje } from "@/lib/viaje-numero";

const INTERVALO_MS = 30_000;

type WakeLockSentinelLike = { release: () => Promise<void> };

function horaAR(d: Date) {
  return d.toLocaleTimeString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** "recién", "hace 25 s", "hace 3 min", "hace 1 h". */
function haceTxt(desde: Date, ahora: number) {
  const s = Math.max(0, Math.round((ahora - desde.getTime()) / 1000));
  if (s < 10) return "recién";
  if (s < 60) return `hace ${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `hace ${m} min`;
  return `hace ${Math.floor(m / 60)} h`;
}

type EstadoGps = { tono: "ok" | "aviso" | "error" | "apagado"; titulo: string; detalle?: string };

export default function ChoferClient({
  token,
  numero,
  origen,
  destino,
  contenedor,
}: {
  token: string;
  numero: number;
  origen: string;
  destino: string;
  contenedor: string | null;
}) {
  // ── GPS ──
  const [compartiendo, setCompartiendo] = useState(false);
  const [estado, setEstado] = useState("");
  const [errorGps, setErrorGps] = useState("");
  const [ultimoEnvio, setUltimoEnvio] = useState<Date | null>(null);
  const [enTerminal, setEnTerminal] = useState(false);
  const [sinPermiso, setSinPermiso] = useState(false);
  // Reloj solo para refrescar el "último envío hace X" en pantalla (no afecta el envío).
  const [ahora, setAhora] = useState(() => Date.now());
  const watchRef = useRef<number | null>(null);
  const ultimoEnvioRef = useRef(0);
  const enviandoRef = useRef(false);
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);

  async function pedirWakeLock() {
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> } };
      if (nav.wakeLock) wakeRef.current = await nav.wakeLock.request("screen");
    } catch {
      /* no disponible o denegado: seguimos igual */
    }
  }

  async function enviar(pos: GeolocationPosition) {
    const ahora = Date.now();
    if (enviandoRef.current || ahora - ultimoEnvioRef.current < INTERVALO_MS) return;
    enviandoRef.current = true;
    try {
      const res = await fetch("/api/gps/ping", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      });
      if (res.status === 401) {
        detener();
        setErrorGps("El link venció: el viaje ya está cerrado.");
        return;
      }
      if (!res.ok) throw new Error();
      const data = (await res.json().catch(() => ({}))) as { enTerminal?: unknown };
      setEnTerminal(data.enTerminal === true);
      ultimoEnvioRef.current = ahora;
      setUltimoEnvio(new Date(ahora));
      setEstado("Compartiendo ubicación");
      setErrorGps("");
    } catch {
      setErrorGps("Sin conexión: se reintenta solo.");
    } finally {
      enviandoRef.current = false;
    }
  }

  function iniciar() {
    if (!("geolocation" in navigator)) {
      setErrorGps("Este teléfono no permite compartir ubicación.");
      return;
    }
    setErrorGps("");
    setSinPermiso(false);
    setEstado("Buscando señal GPS…");
    ultimoEnvioRef.current = 0;
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => void enviar(pos),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          detener();
          setSinPermiso(true);
          setErrorGps("Permiso de ubicación denegado. Activalo en la configuración del navegador y volvé a intentar.");
        } else {
          setErrorGps("No se pudo obtener la ubicación. Se reintenta…");
        }
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 60_000 }
    );
    setCompartiendo(true);
    void pedirWakeLock();
  }

  function detener() {
    if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    void wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
    setCompartiendo(false);
    setEstado("");
    setEnTerminal(false);
  }

  // El wake lock se pierde al minimizar: pedirlo de nuevo al volver.
  useEffect(() => {
    function onVis() {
      if (document.visibilityState === "visible" && watchRef.current != null) void pedirWakeLock();
    }
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
      void wakeRef.current?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!compartiendo) return;
    const t = setInterval(() => setAhora(Date.now()), 5_000);
    return () => clearInterval(t);
  }, [compartiendo]);

  // ── Estado del GPS para mostrar ──
  const atrasado = ultimoEnvio != null && ahora - ultimoEnvio.getTime() > INTERVALO_MS * 3;
  const gps: EstadoGps = sinPermiso
    ? { tono: "error", titulo: "Sin permiso de ubicación", detalle: "Activá la ubicación para este sitio en el navegador y tocá de nuevo el botón." }
    : !compartiendo
      ? errorGps
        ? { tono: "error", titulo: "Ubicación apagada", detalle: errorGps }
        : { tono: "apagado", titulo: "Ubicación apagada", detalle: "Tocá el botón para empezar." }
      : !ultimoEnvio
        ? { tono: "aviso", titulo: estado || "Buscando señal GPS…", detalle: errorGps || "Puede tardar unos segundos." }
        : errorGps
          ? { tono: "aviso", titulo: "Activo, con problemas", detalle: errorGps }
          : atrasado
            ? { tono: "aviso", titulo: "Activo, sin envíos recientes", detalle: "Revisá la señal y no cierres esta pantalla." }
            : { tono: "ok", titulo: "Activo: la oficina te ve" };

  const tonoCls: Record<EstadoGps["tono"], string> = {
    ok: "border-green-400/40 bg-green-500/10 text-green-200",
    aviso: "border-amber-300/40 bg-amber-400/10 text-amber-100",
    error: "border-red-400/40 bg-red-500/10 text-red-200",
    apagado: "border-white/15 bg-white/5 text-white/70",
  };
  const puntoCls: Record<EstadoGps["tono"], string> = {
    ok: "bg-green-400 animate-pulse",
    aviso: "bg-amber-300 animate-pulse",
    error: "bg-red-400",
    apagado: "bg-white/40",
  };

  return (
    <div className="space-y-4">
      {/* Viaje */}
      <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
        <div className="mb-1 flex items-baseline justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-white/50">
          Tu viaje <span className="font-mono text-sm normal-case tracking-normal text-[#E8C96A]">{formatNumeroViaje(numero)}</span>
        </div>
        <div className="text-xl font-bold leading-snug break-words">
          {origen} <span className="text-[#C9A84C]">→</span> {destino}
        </div>
        {contenedor && (
          <div className="mt-2 inline-block rounded-lg bg-[#C9A84C]/15 px-2.5 py-1 font-mono text-base text-[#E8C96A]">
            {contenedor}
          </div>
        )}
      </div>

      {enTerminal && (
        <div role="status" aria-live="polite" className="flex gap-3 rounded-2xl bg-[#C9A84C] p-4 text-[#0F1A2E] shadow-lg shadow-black/30">
          <Flag className="mt-0.5 size-7 shrink-0" aria-hidden />
          <div>
            <p className="text-lg font-extrabold leading-snug">Estás en la terminal TPR</p>
            <p className="mt-1 text-base">Cuando te den el EIR, sacale una foto con el botón de abajo.</p>
          </div>
        </div>
      )}

      {/* GPS */}
      <section className="rounded-2xl border border-white/10 bg-white/5 p-4">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
          <MapPin className="size-5 text-[#C9A84C]" aria-hidden /> Ubicación
        </h2>

        <div role="status" aria-live="polite" className={`mb-4 rounded-xl border px-3 py-3 ${tonoCls[gps.tono]}`}>
          <p className="flex items-center gap-2 text-base font-semibold">
            <span className={`inline-block size-2.5 shrink-0 rounded-full ${puntoCls[gps.tono]}`} aria-hidden />
            {gps.titulo}
          </p>
          {gps.detalle && <p className="mt-1 text-sm opacity-90">{gps.detalle}</p>}
          {ultimoEnvio && compartiendo && (
            <p className="mt-1 text-sm opacity-80">
              Último envío: {haceTxt(ultimoEnvio, ahora)} ({horaAR(ultimoEnvio)})
            </p>
          )}
        </div>

        {!compartiendo ? (
          <button
            type="button"
            onClick={iniciar}
            className="flex w-full min-h-16 items-center justify-center gap-3 rounded-2xl bg-[#C9A84C] px-4 text-lg font-extrabold text-[#0F1A2E] shadow-lg shadow-black/20 transition-transform active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#E8C96A]/60"
          >
            <Navigation className="size-6" aria-hidden /> Compartir ubicación
          </button>
        ) : (
          <button
            type="button"
            onClick={detener}
            className="flex w-full min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-white/25 px-4 text-base font-bold text-white transition-transform active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
          >
            <Square className="size-5" aria-hidden /> Dejar de compartir
          </button>
        )}
        <p className="mt-3 text-sm text-white/60">
          Dejá esta pantalla abierta mientras manejás. Si la cerrás, la oficina deja de verte.
        </p>
      </section>

      <FotosChofer token={token} />

      <p className="pb-4 text-center text-xs text-white/40">¿Algún problema? Llamá a la oficina.</p>
    </div>
  );
}
