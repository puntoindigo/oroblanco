"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, FileText, Flag, Loader2, MapPin, Navigation, Scale, Square } from "lucide-react";
import { achicarFoto } from "@/lib/imagen-cliente";

const INTERVALO_MS = 30_000;

const MOVIMIENTOS: Record<string, string> = {
  ENTREGA_LLENO: "Entrega lleno",
  RECEPCION_LLENO: "Recepción lleno",
  ENTREGA_VACIO: "Entrega vacío",
  RECEPCION_VACIO: "Recepción vacío",
  OTRO: "Otro",
};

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
  origen,
  destino,
  contenedor,
}: {
  token: string;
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

  const btnFoto = (ocupado: boolean) =>
    `flex w-full min-h-16 items-center justify-center gap-3 rounded-2xl px-4 text-lg font-bold cursor-pointer select-none transition-transform active:scale-[0.98] focus-within:ring-4 focus-within:ring-[#C9A84C]/50 ${
      ocupado ? "bg-white/15 text-white/60 cursor-wait" : "bg-white text-[#0F1A2E]"
    }`;

  return (
    <div className="space-y-4">
      {/* Viaje */}
      <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
        <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/50">Tu viaje</div>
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

      <p className="pb-4 text-center text-xs text-white/40">¿Algún problema? Llamá a la oficina.</p>
    </div>
  );
}
