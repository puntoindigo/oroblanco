"use client";

import { useEffect, useRef, useState } from "react";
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
    setEstado("Buscando señal GPS…");
    ultimoEnvioRef.current = 0;
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => void enviar(pos),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          detener();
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
          `Recibido ✓ Contenedor ${eir.contenedorNum}${eir.movimiento ? ` · ${MOVIMIENTOS[eir.movimiento] ?? eir.movimiento}` : ""}`
        );
      } else {
        setResultadoEir("Recibido ✓ Lo revisa la oficina.");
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
          ? `Recibido ✓ ${peso.toLocaleString("es-AR")} kg ${p?.pesoNeto != null ? "neto" : "bruto"}`
          : "Recibido ✓ Lo revisa la oficina."
      );
    } catch (e) {
      setErrorPesada(e instanceof Error ? e.message : "No se pudo subir la foto");
    } finally {
      setSubiendoPesada(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white/5 border border-white/10 rounded-xl p-4">
        <div className="text-white/50 text-[11px] uppercase tracking-wider mb-1">Viaje</div>
        <div className="font-semibold text-lg">
          {origen} → {destino}
        </div>
        {contenedor && <div className="text-[#C9A84C] font-mono text-sm mt-1">Contenedor {contenedor}</div>}
      </div>

      {enTerminal && (
        <div role="status" aria-live="polite" className="bg-[#C9A84C] text-[#0F1A2E] rounded-xl p-4 font-bold text-lg leading-snug">
          🏁 Estás en la terminal TPR — acordate de subir el EIR
          <p className="font-normal text-sm mt-1">Usá el botón &quot;Subir foto del EIR&quot; de abajo apenas te lo entreguen.</p>
        </div>
      )}

      {/* GPS */}
      <section className="bg-white/5 border border-white/10 rounded-xl p-4">
        <h2 className="font-bold mb-1">📍 Ubicación</h2>
        <p className="text-white/60 text-sm mb-4">
          Dejá esta pantalla abierta mientras manejás para que la oficina vea dónde está el camión.
        </p>
        {!compartiendo ? (
          <button
            type="button"
            onClick={iniciar}
            className="w-full bg-[#C9A84C] text-[#0F1A2E] font-bold text-lg py-4 rounded-xl active:scale-[0.98] transition-transform"
          >
            Compartir ubicación
          </button>
        ) : (
          <button
            type="button"
            onClick={detener}
            className="w-full border-2 border-white/30 text-white font-bold text-lg py-4 rounded-xl"
          >
            Detener
          </button>
        )}
        {estado && (
          <p className="mt-3 text-sm text-green-300 flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-green-400 animate-pulse" /> {estado}
          </p>
        )}
        {ultimoEnvio && <p className="mt-1 text-xs text-white/50">Último envío: {horaAR(ultimoEnvio)}</p>}
        {errorGps && <p className="mt-3 text-sm text-red-300">{errorGps}</p>}
      </section>

      {/* EIR */}
      <section className="bg-white/5 border border-white/10 rounded-xl p-4">
        <h2 className="font-bold mb-1">📄 Foto del EIR</h2>
        <p className="text-white/60 text-sm mb-4">Sacale una foto clara y derecha al comprobante de la terminal.</p>
        <label
          className={`block w-full text-center font-bold text-lg py-4 rounded-xl cursor-pointer ${
            subiendo ? "bg-white/20 text-white/60" : "bg-white text-[#0F1A2E]"
          }`}
        >
          {subiendo ? "Subiendo y leyendo…" : "📷 Subir foto del EIR"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            disabled={subiendo}
            onChange={(e) => {
              void subirEir(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {resultadoEir && <p className="mt-3 text-sm text-green-300">{resultadoEir}</p>}
        {errorEir && <p className="mt-3 text-sm text-red-300">{errorEir}</p>}
      </section>

      {/* Ticket de pesada */}
      <section className="bg-white/5 border border-white/10 rounded-xl p-4">
        <h2 className="font-bold mb-1">⚖️ Ticket de pesada</h2>
        <p className="text-white/60 text-sm mb-4">Foto del ticket de la balanza, con los pesos bien legibles.</p>
        <label
          className={`block w-full text-center font-bold text-lg py-4 rounded-xl cursor-pointer ${
            subiendoPesada ? "bg-white/20 text-white/60" : "bg-white text-[#0F1A2E]"
          }`}
        >
          {subiendoPesada ? "Subiendo y leyendo…" : "📷 Subir ticket de pesada"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            disabled={subiendoPesada}
            onChange={(e) => {
              void subirPesada(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {resultadoPesada && <p className="mt-3 text-sm text-green-300">{resultadoPesada}</p>}
        {errorPesada && <p className="mt-3 text-sm text-red-300">{errorPesada}</p>}
      </section>
    </div>
  );
}
