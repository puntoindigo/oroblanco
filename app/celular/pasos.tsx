"use client";

// Piezas compartidas del alta (/celular/alta/[codigo]) y de la app del celular (/celular):
// detección de instalación/plataforma, permiso de GPS y los pasos "Instalar" y "Activar ubicación".
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Check, Compass, Copy, Globe, Download, EllipsisVertical, MapPin, MapPinOff, Share, SquarePlus } from "lucide-react";

export const LS_TOKEN = "ob_celular_token";
export const LS_SIN_INSTALAR = "ob_celular_sin_instalar";
export const LS_GPS_OK = "ob_celular_gps_ok";

export function leerLS(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
export function escribirLS(k: string, v: string | null) {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* modo privado: seguimos con la cookie */
  }
  window.dispatchEvent(new Event("ob-ls"));
}

function suscribirLS(cb: () => void) {
  window.addEventListener("ob-ls", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("ob-ls", cb);
    window.removeEventListener("storage", cb);
  };
}

/** Valor de localStorage reactivo. undefined en el servidor y durante la hidratación. */
export function useLS(k: string): string | null | undefined {
  return useSyncExternalStore(
    suscribirLS,
    () => leerLS(k),
    () => undefined
  );
}

// ── Entorno ──────────────────────────────────────────────────────────────────

export type Plataforma = "android" | "ios" | "otro";
export type Entorno = {
  plataforma: Plataforma;
  /** Abierta como app instalada (no en una pestaña del navegador). */
  instalada: boolean;
  /** Navegador que sabe instalar: Chrome/Samsung en Android, Safari en iPhone. */
  navegadorOk: boolean;
};

type BipEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type VentanaOB = Window & { __obBip?: BipEvent | null };

export function detectarEntorno(): Entorno {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const instalada =
    ["standalone", "fullscreen", "minimal-ui"].some((m) => matchMedia(`(display-mode: ${m})`).matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const enApp = /FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)/.test(ua);
  const navegadorOk = ios
    ? !enApp && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua)
    : android
      ? !enApp && /Chrome\/|SamsungBrowser/.test(ua) && !/Firefox|OPR\//.test(ua)
      : false;
  return { plataforma: ios ? "ios" : android ? "android" : "otro", instalada, navegadorOk };
}

/** Entorno del navegador; null en el render del servidor y en el primer render del cliente. */
export function useEntorno(): Entorno | null {
  const [e, setE] = useState<Entorno | null>(null);
  useEffect(() => {
    const actualizar = () => setE(detectarEntorno());
    actualizar();
    const mq = matchMedia("(display-mode: standalone)");
    mq.addEventListener("change", actualizar);
    window.addEventListener("appinstalled", actualizar);
    return () => {
      mq.removeEventListener("change", actualizar);
      window.removeEventListener("appinstalled", actualizar);
    };
  }, []);
  return e;
}

/** Evento beforeinstallprompt capturado por el script del layout (Android/Chrome). */
function suscribirBip(cb: () => void) {
  window.addEventListener("ob-bip", cb);
  return () => window.removeEventListener("ob-bip", cb);
}
function useBip(): BipEvent | null {
  return useSyncExternalStore(
    suscribirBip,
    () => (window as VentanaOB).__obBip ?? null,
    () => null
  );
}

// ── Permiso de GPS ───────────────────────────────────────────────────────────

export type PermisoGps = "concedido" | "denegado" | "preguntar" | "desconocido";

const DE_API: Record<PermissionState, PermisoGps> = { granted: "concedido", denied: "denegado", prompt: "preguntar" };

/** Estado del permiso de ubicación (Permissions API; si no existe, lo que se vio la última vez). */
export function usePermisoGps(): [PermisoGps | null, (p: PermisoGps) => void] {
  const [p, setP] = useState<PermisoGps | null>(null);
  const fijar = useCallback((v: PermisoGps) => {
    setP(v);
    if (v === "concedido") escribirLS(LS_GPS_OK, "1");
    if (v === "denegado") escribirLS(LS_GPS_OK, null);
  }, []);
  useEffect(() => {
    let st: PermissionStatus | null = null;
    let vivo = true;
    const onChange = () => st && fijar(DE_API[st.state]);
    const sinApi = () => vivo && setP(leerLS(LS_GPS_OK) ? "concedido" : "desconocido");
    if (!("geolocation" in navigator)) {
      void Promise.resolve().then(() => vivo && setP("denegado"));
      return;
    }
    if (!navigator.permissions?.query) {
      void Promise.resolve().then(sinApi);
      return;
    }
    navigator.permissions
      .query({ name: "geolocation" })
      .then((s) => {
        if (!vivo) return;
        st = s;
        fijar(DE_API[s.state]);
        s.addEventListener("change", onChange);
      })
      .catch(sinApi);
    return () => {
      vivo = false;
      st?.removeEventListener("change", onChange);
    };
  }, [fijar]);
  return [p, fijar];
}

/** Pide una posición (dispara el cartel de permiso del sistema). */
export function pedirPosicion(): Promise<GeolocationPosition> {
  return new Promise((ok, mal) =>
    navigator.geolocation.getCurrentPosition(ok, mal, { enableHighAccuracy: true, timeout: 30_000, maximumAge: 15_000 })
  );
}

// ── UI ───────────────────────────────────────────────────────────────────────

export const btnPrincipal =
  "flex w-full min-h-16 items-center justify-center gap-3 rounded-2xl bg-[#C9A84C] px-4 text-lg font-extrabold text-[#0F1A2E] shadow-lg shadow-black/20 transition-transform active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#E8C96A]/60 disabled:opacity-60";
export const linkSecundario = "block w-full py-3 text-center text-sm text-white/60 underline underline-offset-4";

export function Tarjeta({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-white/10 bg-white/5 p-4 ${className}`}>{children}</section>;
}

export function Progreso({ paso, total }: { paso: number; total: number }) {
  return (
    <div className="mb-4 flex items-center gap-1.5" aria-label={`Paso ${paso} de ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1.5 flex-1 rounded-full ${i < paso ? "bg-[#C9A84C]" : "bg-white/15"}`} />
      ))}
    </div>
  );
}

function Instruccion({ n, icono, children }: { n: number; icono: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-xl bg-white/5 p-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#C9A84C] text-sm font-black text-[#0F1A2E]">{n}</span>
      <span className="flex-1 text-base leading-snug">{children}</span>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white text-[#0F1A2E] [&_svg]:size-6" aria-hidden>
        {icono}
      </span>
    </li>
  );
}

function CopiarLink() {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={btnPrincipal}
      onClick={() =>
        navigator.clipboard?.writeText(location.href).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 2000);
        })
      }
    >
      {ok ? <Check className="size-6" aria-hidden /> : <Copy className="size-6" aria-hidden />} {ok ? "Copiado" : "Copiar link"}
    </button>
  );
}

/**
 * Paso "Instalar la app". Android/Chrome: botón que abre el instalador del sistema (o el menú ⋮ si
 * Chrome todavía no lo ofrece). iPhone/Safari: Compartir → Agregar a inicio. Otro navegador: abrir en
 * Chrome/Safari. `onSaltear` permite seguir en el navegador (la ubicación anda solo con la pantalla abierta).
 */
export function PasoInstalar({ entorno, onSaltear }: { entorno: Entorno; onSaltear: () => void }) {
  const bip = useBip();
  const [instalando, setInstalando] = useState(false);
  const [aceptada, setAceptada] = useState(false);
  const [sinBip, setSinBip] = useState(false);

  // Chrome puede tardar unos segundos en ofrecer la instalación; si no llega, mostramos el menú ⋮.
  useEffect(() => {
    if (bip) return;
    const t = setTimeout(() => setSinBip(true), 3000);
    return () => clearTimeout(t);
  }, [bip]);

  async function instalar() {
    if (!bip) return;
    setInstalando(true);
    try {
      await bip.prompt();
      const r = await bip.userChoice;
      if (r.outcome === "accepted") setAceptada(true);
      (window as VentanaOB).__obBip = null;
    } finally {
      setInstalando(false);
    }
  }

  const titulo = <h1 className="mb-2 text-2xl font-extrabold leading-tight">Instalá la app</h1>;
  const saltear = (
    <button type="button" className={linkSecundario} onClick={onSaltear}>
      Seguir sin instalar
    </button>
  );

  if (entorno.plataforma === "otro") {
    return (
      <Tarjeta>
        {titulo}
        <p className="mb-4 text-base text-white/75">Abrí este link en el celular que va en el camión (escaneá el QR con la cámara).</p>
        <CopiarLink />
        {saltear}
      </Tarjeta>
    );
  }

  if (!entorno.navegadorOk) {
    const nav = entorno.plataforma === "ios" ? "Safari" : "Chrome";
    return (
      <Tarjeta>
        {titulo}
        <p className="mb-4 flex items-center gap-2 text-base text-white/75">
          {entorno.plataforma === "ios" ? <Compass className="size-5 shrink-0" aria-hidden /> : <Globe className="size-5 shrink-0" aria-hidden />}
          Este navegador no instala apps. Copiá el link y abrilo en {nav}.
        </p>
        <CopiarLink />
        {saltear}
      </Tarjeta>
    );
  }

  if (entorno.plataforma === "ios") {
    return (
      <Tarjeta>
        {titulo}
        <p className="mb-3 text-base text-white/75">Así queda como una app y la ubicación funciona mejor.</p>
        <ol className="mb-4 space-y-2">
          <Instruccion n={1} icono={<Share />}>
            Tocá <b>Compartir</b> (abajo en el medio)
          </Instruccion>
          <Instruccion n={2} icono={<SquarePlus />}>
            Elegí <b>Agregar a inicio</b> (deslizá hacia abajo si no aparece)
          </Instruccion>
          <Instruccion n={3} icono={<span className="text-xs font-black">OB</span>}>
            Tocá <b>Agregar</b> y abrí <b>OB Chofer</b> desde el inicio
          </Instruccion>
        </ol>
        {saltear}
      </Tarjeta>
    );
  }

  // Android
  if (aceptada) {
    return (
      <Tarjeta>
        {titulo}
        <p className="mb-4 text-base text-white/75">
          Listo. Abrí <b>OB Chofer</b> desde la pantalla de inicio para seguir.
        </p>
        <button type="button" className={btnPrincipal} onClick={onSaltear}>
          Ya la abrí / seguir acá
        </button>
      </Tarjeta>
    );
  }
  return (
    <Tarjeta>
      {titulo}
      <p className="mb-4 text-base text-white/75">Así queda como una app en la pantalla de inicio y la ubicación funciona mejor.</p>
      {bip ? (
        <button type="button" className={btnPrincipal} onClick={instalar} disabled={instalando}>
          <Download className="size-6" aria-hidden /> Instalar app
        </button>
      ) : sinBip ? (
        <ol className="mb-2 space-y-2">
          <Instruccion n={1} icono={<EllipsisVertical />}>
            Tocá el menú <b>⋮</b> (arriba a la derecha)
          </Instruccion>
          <Instruccion n={2} icono={<Download />}>
            Elegí <b>Instalar app</b> o <b>Agregar a pantalla de inicio</b>
          </Instruccion>
          <Instruccion n={3} icono={<span className="text-xs font-black">OB</span>}>
            Abrí <b>OB Chofer</b> desde el inicio
          </Instruccion>
        </ol>
      ) : (
        <p className="py-4 text-center text-white/60">Preparando…</p>
      )}
      {saltear}
    </Tarjeta>
  );
}

/** Paso "Activar ubicación": explica antes de pedir el permiso; si lo niegan, cómo habilitarlo. */
export function PasoGps({
  entorno,
  permiso,
  onConcedido,
  onDenegado,
}: {
  entorno: Entorno;
  permiso: PermisoGps | null;
  onConcedido: (pos: GeolocationPosition) => void;
  onDenegado: () => void;
}) {
  const [pidiendo, setPidiendo] = useState(false);
  const [error, setError] = useState("");

  async function pedir() {
    setPidiendo(true);
    setError("");
    try {
      onConcedido(await pedirPosicion());
    } catch (e) {
      const err = e as GeolocationPositionError;
      if (err?.code === 1) onDenegado();
      else setError("No encontramos señal. Activá la Ubicación del teléfono (barra de arriba) y probá de nuevo.");
    } finally {
      setPidiendo(false);
    }
  }

  if (permiso === "denegado") {
    return (
      <Tarjeta>
        <h1 className="mb-2 flex items-center gap-2 text-2xl font-extrabold leading-tight">
          <MapPinOff className="size-7 text-red-300" aria-hidden /> Ubicación bloqueada
        </h1>
        <p className="mb-3 text-base text-white/75">Sin ubicación la oficina no ve el camión. Habilitala así:</p>
        {entorno.plataforma === "ios" ? (
          <ol className="mb-4 list-decimal space-y-1.5 pl-5 text-base">
            <li>Abrí <b>Ajustes</b> → <b>Privacidad y seguridad</b> → <b>Localización</b> (activada).</li>
            <li>Entrá a <b>Sitios web de Safari</b> y elegí <b>Al usar la app</b>.</li>
            <li>Volvé acá y tocá <b>Probar de nuevo</b>.</li>
          </ol>
        ) : (
          <ol className="mb-4 list-decimal space-y-1.5 pl-5 text-base">
            <li>Mantené apretado el ícono <b>OB Chofer</b> → <b>Información de la app</b> → <b>Permisos</b> → <b>Ubicación</b> → <b>Permitir</b>.</li>
            <li>Si está abierta en Chrome: tocá el ícono a la izquierda de la dirección → <b>Permisos</b> → <b>Ubicación</b> → <b>Permitir</b>.</li>
            <li>Que la <b>Ubicación</b> del teléfono esté activada (barra de arriba).</li>
          </ol>
        )}
        <button type="button" className={btnPrincipal} onClick={pedir} disabled={pidiendo}>
          <MapPin className="size-6" aria-hidden /> {pidiendo ? "Buscando…" : "Probar de nuevo"}
        </button>
        {error && <p role="alert" className="mt-3 text-base text-amber-200">{error}</p>}
      </Tarjeta>
    );
  }

  return (
    <Tarjeta>
      <h1 className="mb-2 text-2xl font-extrabold leading-tight">Activá la ubicación</h1>
      <p className="mb-3 text-base text-white/75">
        La oficina ve dónde está el camión mientras hay un viaje, y sabe sola cuando llegás a la terminal.
      </p>
      <p className="mb-4 rounded-xl bg-white/5 p-3 text-base">
        Ahora el teléfono te va a preguntar: tocá <b>{entorno.plataforma === "ios" ? "Permitir al usar la app" : "Al usar la app"}</b>
        {entorno.plataforma === "android" && <> y dejá activada la <b>ubicación precisa</b></>}.
      </p>
      <button type="button" className={btnPrincipal} onClick={pedir} disabled={pidiendo}>
        <MapPin className="size-6" aria-hidden /> {pidiendo ? "Buscando señal…" : "Activar ubicación"}
      </button>
      {error && <p role="alert" className="mt-3 text-base text-amber-200">{error}</p>}
    </Tarjeta>
  );
}

/** Batería (solo Chrome/Android la informa). */
export async function leerBateria(): Promise<number | null> {
  try {
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number }> };
    const b = await nav.getBattery?.();
    return b ? Math.round(b.level * 100) : null;
  } catch {
    return null;
  }
}
