"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Link2, Loader2, MapPin, Send, Truck, User } from "lucide-react";
import {
  LS_SIN_INSTALAR,
  LS_TOKEN,
  PasoGps,
  PasoInstalar,
  Progreso,
  Tarjeta,
  btnPrincipal,
  escribirLS,
  leerBateria,
  linkSecundario,
  pedirPosicion,
  useLS,
  useEntorno,
  usePermisoGps,
} from "../../pasos";

function Asignado({ camion, chofer }: { camion: string | null; chofer: string | null }) {
  return (
    <div className="space-y-1.5 text-lg">
      {camion && (
        <p className="flex items-center gap-2">
          <Truck className="size-5 shrink-0 text-[#C9A84C]" aria-hidden /> Camión <b className="font-mono">{camion}</b>
        </p>
      )}
      {chofer && (
        <p className="flex items-center gap-2">
          <User className="size-5 shrink-0 text-[#C9A84C]" aria-hidden /> {chofer}
        </p>
      )}
    </div>
  );
}

/**
 * Alta guiada, un botón por paso: 1) instalar la app, 2) permiso de ubicación, 3) vincular (canjea el
 * código por el token del celular), 4) listo + prueba de envío.
 */
export default function AsistenteAlta({ codigo, camion, chofer }: { codigo: string; camion: string | null; chofer: string | null }) {
  const entorno = useEntorno();
  const [permiso, setPermiso] = usePermisoGps();
  const sinInstalar = !!useLS(LS_SIN_INSTALAR);
  const [token, setToken] = useState<string | null>(null);
  const [vinculando, setVinculando] = useState(false);
  const [error, setError] = useState("");
  const [prueba, setPrueba] = useState<"no" | "enviando" | "ok" | "error">("no");

  async function vincular() {
    if (!entorno) return;
    setVinculando(true);
    setError("");
    try {
      const res = await fetch("/api/dispositivos/alta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, plataforma: entorno.plataforma, instalada: entorno.instalada, gpsPermiso: permiso }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || typeof j.token !== "string") throw new Error(j.error ?? "No se pudo vincular. Probá de nuevo.");
      escribirLS(LS_TOKEN, j.token);
      setToken(j.token);
    } catch (e) {
      // fetch tira TypeError ("Failed to fetch") cuando no hay señal: mensaje en criollo.
      setError(
        e instanceof TypeError || !navigator.onLine
          ? "Sin conexión. Revisá los datos o el WiFi y tocá Vincular de nuevo."
          : e instanceof Error ? e.message : "No se pudo vincular. Probá de nuevo."
      );
    } finally {
      setVinculando(false);
    }
  }

  async function probar() {
    if (!token) return;
    setPrueba("enviando");
    try {
      const pos = await pedirPosicion();
      const res = await fetch("/api/dispositivos/ping", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          bateria: await leerBateria(),
          instalada: entorno?.instalada ?? false,
        }),
      });
      setPrueba(res.ok ? "ok" : "error");
    } catch {
      setPrueba("error");
    }
  }

  if (!entorno || permiso === null) {
    return <p className="py-10 text-center text-white/60">Cargando…</p>;
  }

  if (token) {
    return (
      <div className="space-y-4">
        <Progreso paso={4} total={4} />
        <Tarjeta>
          <h1 className="mb-3 flex items-center gap-2 text-2xl font-extrabold">
            <CheckCircle2 className="size-7 text-green-300" aria-hidden /> Listo
          </h1>
          <Asignado camion={camion} chofer={chofer} />
          <p className="mt-3 flex items-center gap-2 text-base text-green-200">
            <MapPin className="size-5" aria-hidden /> Ubicación activada
          </p>
          {!entorno.instalada && (
            <p className="mt-1 text-sm text-amber-200">La app no está instalada: la ubicación se manda solo con la pantalla abierta.</p>
          )}
        </Tarjeta>
        {prueba === "ok" ? (
          <>
            <p role="status" className="flex items-center gap-2 rounded-2xl border border-green-400/40 bg-green-500/10 p-4 text-lg font-semibold text-green-200">
              <CheckCircle2 className="size-6" aria-hidden /> La oficina recibió la ubicación
            </p>
            <button type="button" className={btnPrincipal} onClick={() => location.replace("/celular")}>
              Abrir la app
            </button>
          </>
        ) : (
          <>
            <button type="button" className={btnPrincipal} onClick={probar} disabled={prueba === "enviando"}>
              {prueba === "enviando" ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <Send className="size-6" aria-hidden />}
              {prueba === "enviando" ? "Enviando…" : "Probar envío"}
            </button>
            {prueba === "error" && (
              <>
                <p role="alert" className="text-base text-amber-200">No llegó. Revisá la señal y la ubicación y probá de nuevo.</p>
                <button type="button" className={linkSecundario} onClick={() => location.replace("/celular")}>
                  Seguir igual y abrir la app
                </button>
              </>
            )}
          </>
        )}
      </div>
    );
  }

  const instalar = !entorno.instalada && !sinInstalar;
  const gps = permiso !== "concedido";

  return (
    <div className="space-y-4">
      <Progreso paso={instalar ? 1 : gps ? 2 : 3} total={4} />
      {instalar ? (
        <PasoInstalar
          entorno={entorno}
          onSaltear={() => escribirLS(LS_SIN_INSTALAR, "1")}
        />
      ) : gps ? (
        <PasoGps entorno={entorno} permiso={permiso} onConcedido={() => setPermiso("concedido")} onDenegado={() => setPermiso("denegado")} />
      ) : (
        <Tarjeta>
          <h1 className="mb-3 text-2xl font-extrabold leading-tight">Vincular este celular</h1>
          <Asignado camion={camion} chofer={chofer} />
          <p className="mt-3 mb-4 text-base text-white/70">Queda asignado y manda la ubicación cuando haya un viaje.</p>
          <button type="button" className={btnPrincipal} onClick={vincular} disabled={vinculando}>
            {vinculando ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <Link2 className="size-6" aria-hidden />}
            {vinculando ? "Vinculando…" : "Vincular celular"}
          </button>
          {error && <p role="alert" className="mt-3 text-base text-red-300">{error}</p>}
        </Tarjeta>
      )}
    </div>
  );
}

/** Código usado o vencido. Si este celular ya tiene alta, va directo a la app. */
export function CodigoInvalido() {
  const token = useLS(LS_TOKEN);
  useEffect(() => {
    if (token) location.replace("/celular");
  }, [token]);
  if (token !== null) return <p className="py-10 text-center text-white/60">Cargando…</p>;
  return (
    <div className="rounded-2xl border border-red-400/30 bg-red-500/10 p-6 text-center">
      <h1 className="mb-2 text-xl font-bold">Este código no sirve</h1>
      <p className="text-base text-white/70">Ya se usó o venció (dura 24 horas). Pedile a la oficina un código nuevo.</p>
      <Link href="/celular" className={linkSecundario}>
        Tengo otro código
      </Link>
    </div>
  );
}
