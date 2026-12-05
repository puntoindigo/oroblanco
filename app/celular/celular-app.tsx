"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Flag, MapPin, QrCode, Truck, User } from "lucide-react";
import FotosChofer from "@/app/chofer/[token]/fotos-chofer";
import {
  LS_SIN_INSTALAR,
  LS_TOKEN,
  PasoGps,
  PasoInstalar,
  Tarjeta,
  btnPrincipal,
  escribirLS,
  leerBateria,
  useLS,
  useEntorno,
  usePermisoGps,
  type Entorno,
} from "./pasos";
import { formatNumeroViaje } from "@/lib/viaje-numero";

/** Cada cuánto se manda la ubicación: seguido con viaje, de vez en cuando sin viaje (para "última señal"). */
const INTERVALO_VIAJE_MS = 30_000;
const INTERVALO_SIN_VIAJE_MS = 120_000;
const REFRESCO_ESTADO_MS = 60_000;

type Estado = {
  nombre: string;
  camion: string | null;
  chofer: string | null;
  viaje: { id: string; numero?: number; estado: string; origen: string; destino: string; contenedor: string | null; token: string | null } | null;
};

type WakeLockSentinelLike = { release: () => Promise<void> };

function hace(d: number, ahora: number) {
  const s = Math.max(0, Math.round((ahora - d) / 1000));
  if (s < 10) return "recién";
  if (s < 60) return `hace ${s} s`;
  return `hace ${Math.floor(s / 60)} min`;
}

/**
 * App del celular de la flota. Sin alta → pide escanear el QR (o tipear el código). Con alta: si no
 * está instalada o no hay permiso de ubicación vuelve a mostrar ese paso; si está todo bien, manda la
 * ubicación sola, muestra el viaje del camión/chofer y los botones de foto del EIR y del ticket.
 */
export default function CelularApp() {
  const tokenLS = useLS(LS_TOKEN);
  const sinInstalar = !!useLS(LS_SIN_INSTALAR);
  // Recuperación por cookie: "probando" mientras se consulta, "sin" si no hay alta.
  const [recuperacion, setRecuperacion] = useState<"probando" | "sin" | null>(null);
  const [baja, setBaja] = useState(false);
  const entorno = useEntorno();
  const [permiso, setPermiso] = usePermisoGps();

  useEffect(() => {
    if (tokenLS !== null || baja) return;
    // Sin localStorage: probamos con la cookie httpOnly (/celular/recuperar).
    let vivo = true;
    fetch("/celular/recuperar", { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { token?: string } | null) => {
        if (!vivo) return;
        if (j?.token) escribirLS(LS_TOKEN, j.token);
        else setRecuperacion("sin");
      })
      .catch(() => vivo && setRecuperacion("sin"));
    return () => {
      vivo = false;
    };
  }, [tokenLS, baja]);

  const darDeBaja = useCallback(() => {
    setBaja(true);
    escribirLS(LS_TOKEN, null);
  }, []);

  const token = tokenLS ?? (baja || recuperacion === "sin" ? null : undefined);

  if (token === undefined || !entorno || permiso === null) return <p className="py-10 text-center text-white/60">Cargando…</p>;
  if (!token) return <SinAlta baja={baja} />;
  if (!entorno.instalada && !sinInstalar) {
    return (
      <PasoInstalar
        entorno={entorno}
        onSaltear={() => escribirLS(LS_SIN_INSTALAR, "1")}
      />
    );
  }
  if (permiso !== "concedido") {
    return (
      <PasoGps
        entorno={entorno}
        permiso={permiso}
        onConcedido={() => setPermiso("concedido")}
        onDenegado={() => {
          setPermiso("denegado");
          void informar(token, { gpsPermiso: "denegado" });
        }}
      />
    );
  }
  return <Principal token={token} entorno={entorno} onBaja={darDeBaja} onSinPermiso={() => setPermiso("denegado")} />;
}

function informar(token: string, datos: Record<string, unknown>) {
  return fetch("/api/dispositivos/estado", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(datos),
  }).catch(() => null);
}

function SinAlta({ baja }: { baja: boolean }) {
  const router = useRouter();
  const [codigo, setCodigo] = useState("");
  const limpio = codigo.toUpperCase().replace(/[^0-9A-Z]/g, "");
  return (
    <Tarjeta>
      <h1 className="mb-2 flex items-center gap-2 text-2xl font-extrabold leading-tight">
        <QrCode className="size-7 text-[#C9A84C]" aria-hidden /> {baja ? "Celular dado de baja" : "Dar de alta este celular"}
      </h1>
      <p className="mb-4 text-base text-white/75">
        {baja ? "La oficina dio de baja este celular. " : ""}
        Escaneá con la cámara el QR que te muestran en la oficina (Flota → Celulares). O tipeá el código:
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (limpio.length === 10) router.push(`/celular/alta/${limpio}`);
        }}
        className="space-y-3"
      >
        <input
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          placeholder="XXXX-XXXX-XX"
          autoCapitalize="characters"
          autoComplete="off"
          aria-label="Código de alta"
          className="h-14 w-full rounded-xl border border-white/20 bg-white/10 px-4 text-center font-mono text-xl tracking-widest text-white placeholder:text-white/30"
        />
        <button type="submit" className={btnPrincipal} disabled={limpio.length !== 10}>
          Seguir
        </button>
      </form>
    </Tarjeta>
  );
}

function Principal({
  token,
  entorno,
  onBaja,
  onSinPermiso,
}: {
  token: string;
  entorno: Entorno;
  onBaja: () => void;
  onSinPermiso: () => void;
}) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [errorRed, setErrorRed] = useState(false);
  const [ultimoEnvio, setUltimoEnvio] = useState<number | null>(null);
  const [errorGps, setErrorGps] = useState("");
  const [enTerminal, setEnTerminal] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const posRef = useRef<GeolocationPosition | null>(null);
  const ultimoEnvioRef = useRef(0);
  const enviandoRef = useRef(false);
  const conViajeRef = useRef(false);
  const viajeIdRef = useRef<string | null>(null);
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);

  const cargarEstado = useCallback(async () => {
    try {
      const r = await fetch("/api/dispositivos/estado", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      if (r.status === 401) return onBaja();
      if (!r.ok) throw new Error();
      const j = (await r.json()) as Estado;
      setEstado(j);
      setErrorRed(false);
      conViajeRef.current = !!j.viaje;
      viajeIdRef.current = j.viaje?.id ?? null;
    } catch {
      setErrorRed(true);
    }
  }, [token, onBaja]);

  const enviar = useCallback(
    async (forzar = false) => {
      const pos = posRef.current;
      const t = Date.now();
      const intervalo = conViajeRef.current ? INTERVALO_VIAJE_MS : INTERVALO_SIN_VIAJE_MS;
      if (!pos || enviandoRef.current || (!forzar && t - ultimoEnvioRef.current < intervalo)) return;
      enviandoRef.current = true;
      try {
        const r = await fetch("/api/dispositivos/ping", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            bateria: await leerBateria(),
            instalada: entorno.instalada,
          }),
        });
        if (r.status === 401) return onBaja();
        if (!r.ok) throw new Error();
        const j = (await r.json().catch(() => ({}))) as { enTerminal?: boolean; viajeId?: string | null; ignorado?: boolean };
        setEnTerminal(j.enTerminal === true);
        ultimoEnvioRef.current = t;
        setUltimoEnvio(t);
        setErrorRed(false);
        // Cambió el viaje (la oficina asignó uno o se cerró): refrescar lo que se muestra.
        if (!j.ignorado && (j.viajeId ?? null) !== viajeIdRef.current) void cargarEstado();
      } catch {
        setErrorRed(true);
      } finally {
        enviandoRef.current = false;
      }
    },
    [token, entorno.instalada, onBaja, cargarEstado]
  );

  // Estado inicial + refresco periódico + informar instalación/permiso/batería.
  useEffect(() => {
    const t0 = setTimeout(() => void cargarEstado(), 0);
    void leerBateria().then((bateria) =>
      informar(token, { instalada: entorno.instalada, gpsPermiso: "concedido", plataforma: entorno.plataforma, bateria })
    );
    const t = setInterval(() => void cargarEstado(), REFRESCO_ESTADO_MS);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [cargarEstado, token, entorno.instalada, entorno.plataforma]);

  // GPS: seguimos la posición y la mandamos cada INTERVALO (también si el camión está quieto).
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const primera = !posRef.current;
        posRef.current = pos;
        setErrorGps("");
        void enviar(primera);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          void informar(token, { gpsPermiso: "denegado" });
          onSinPermiso();
        } else setErrorGps("Sin señal de GPS. Se reintenta solo.");
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 60_000 }
    );
    const t = setInterval(() => {
      setAhora(Date.now());
      void enviar();
    }, 5_000);
    return () => {
      navigator.geolocation.clearWatch(id);
      clearInterval(t);
    };
  }, [enviar, token, onSinPermiso]);

  // Pantalla encendida mientras hay viaje (el wake lock se pierde al minimizar: se pide de nuevo al volver).
  const hayViaje = !!estado?.viaje;
  useEffect(() => {
    if (!hayViaje) return;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> } };
    async function pedir() {
      try {
        if (nav.wakeLock && document.visibilityState === "visible") wakeRef.current = await nav.wakeLock.request("screen");
      } catch {
        /* no disponible: seguimos igual */
      }
    }
    function onVis() {
      if (document.visibilityState === "visible") {
        void pedir();
        void enviar(true);
      }
    }
    void pedir();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void wakeRef.current?.release().catch(() => {});
      wakeRef.current = null;
    };
  }, [hayViaje, enviar]);

  const atrasado = ultimoEnvio != null && ahora - ultimoEnvio > (hayViaje ? INTERVALO_VIAJE_MS : INTERVALO_SIN_VIAJE_MS) * 3;
  const gpsOk = ultimoEnvio != null && !errorRed && !errorGps && !atrasado;

  return (
    <div className="space-y-4">
      <Tarjeta>
        <div className="space-y-1 text-lg">
          {estado?.camion && (
            <p className="flex items-center gap-2">
              <Truck className="size-5 shrink-0 text-[#C9A84C]" aria-hidden /> Camión <b className="font-mono">{estado.camion}</b>
            </p>
          )}
          {estado?.chofer && (
            <p className="flex items-center gap-2">
              <User className="size-5 shrink-0 text-[#C9A84C]" aria-hidden /> {estado.chofer}
            </p>
          )}
          {!estado && <p className="text-white/60">{errorRed ? "Sin conexión: se reintenta solo." : "Cargando…"}</p>}
        </div>
      </Tarjeta>

      <div
        role="status"
        aria-live="polite"
        className={`rounded-2xl border px-4 py-3 ${gpsOk ? "border-green-400/40 bg-green-500/10 text-green-200" : "border-amber-300/40 bg-amber-400/10 text-amber-100"}`}
      >
        <p className="flex items-center gap-2 text-base font-semibold">
          <MapPin className="size-5" aria-hidden />
          {gpsOk ? "Ubicación activa: la oficina te ve" : ultimoEnvio == null ? "Buscando señal GPS…" : "Ubicación con problemas"}
        </p>
        <p className="mt-1 text-sm opacity-90">
          {errorGps || (errorRed ? "Sin conexión: se reintenta solo." : ultimoEnvio ? `Último envío ${hace(ultimoEnvio, ahora)}` : "Puede tardar unos segundos.")}
        </p>
        {!entorno.instalada && <p className="mt-1 text-sm opacity-90">Sin instalar: dejá esta pantalla abierta.</p>}
      </div>

      {enTerminal && (
        <div className="flex gap-3 rounded-2xl bg-[#C9A84C] p-4 text-[#0F1A2E] shadow-lg shadow-black/30">
          <Flag className="mt-0.5 size-7 shrink-0" aria-hidden />
          <div>
            <p className="text-lg font-extrabold leading-snug">Estás en la terminal TPR</p>
            <p className="mt-1 text-base">Cuando te den el EIR, sacale una foto con el botón de abajo.</p>
          </div>
        </div>
      )}

      {estado &&
        (estado.viaje ? (
          <>
            <Tarjeta>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-white/50">
                Viaje actual
                {estado.viaje.numero != null && (
                  <span className="font-mono text-sm normal-case tracking-normal text-[#E8C96A]">{formatNumeroViaje(estado.viaje.numero)}</span>
                )}
              </div>
              <div className="text-xl font-bold leading-snug break-words">
                {estado.viaje.origen} <span className="text-[#C9A84C]">→</span> {estado.viaje.destino}
              </div>
              {estado.viaje.contenedor && (
                <div className="mt-2 inline-block rounded-lg bg-[#C9A84C]/15 px-2.5 py-1 font-mono text-base text-[#E8C96A]">
                  {estado.viaje.contenedor}
                </div>
              )}
              <p className="mt-3 text-sm text-white/60">Dejá la app abierta mientras manejás: la pantalla queda encendida.</p>
            </Tarjeta>
            {estado.viaje.token && <FotosChofer token={estado.viaje.token} />}
          </>
        ) : (
          <Tarjeta>
            <p className="text-lg font-semibold">Sin viaje asignado ahora</p>
            <p className="mt-1 text-base text-white/60">Cuando la oficina te asigne un viaje aparece acá solo.</p>
          </Tarjeta>
        ))}

      <p className="pb-4 text-center text-xs text-white/40">¿Algún problema? Llamá a la oficina.</p>
    </div>
  );
}
