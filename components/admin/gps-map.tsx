"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { CircleMarker, LayerGroup, Map as LeafletMap } from "leaflet";
import { fechaAR } from "@/lib/imagen-cliente";
import { TPR } from "@/lib/geocercas";

type Punto = { lat: number; lng: number; precision: number | null; timestamp: string };
type GpsData = {
  actual: { lat: number; lng: number; at: string | null } | null;
  recorrido: Punto[];
  linkChofer: string | null;
};

const POLL_MS = 30_000;

function haceTexto(iso: string | null | undefined): string {
  if (!iso) return "";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "hace menos de 1 min";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `hace ${h} h ${min % 60} min` : `hace ${Math.floor(h / 24)} días`;
}

export default function GpsMap({ viajeId }: { viajeId: string }) {
  const contRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const capaRef = useRef<LayerGroup | null>(null);
  const centradoRef = useRef(false);
  const [data, setData] = useState<GpsData | null>(null);
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState(false);

  // Polling de la posición
  useEffect(() => {
    let vivo = true;
    async function cargar() {
      try {
        const res = await fetch(`/api/gps/${viajeId}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`Error ${res.status}`);
        const d = (await res.json()) as GpsData;
        if (vivo) {
          setData(d);
          setError("");
        }
      } catch (e) {
        if (vivo) setError(e instanceof Error ? e.message : "Error al cargar la ubicación");
      }
    }
    cargar();
    const id = setInterval(cargar, POLL_MS);
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, [viajeId]);

  const hayPosicion = !!data?.actual || (data?.recorrido.length ?? 0) > 0;

  // Dibujo del mapa (Leaflet se importa en el cliente para evitar SSR)
  useEffect(() => {
    if (!hayPosicion || !data || !contRef.current) return;
    let cancelado = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelado || !contRef.current) return;
      if (!mapRef.current) {
        mapRef.current = L.map(contRef.current, { zoomControl: true });
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(mapRef.current);
        capaRef.current = L.layerGroup().addTo(mapRef.current);
      }
      const map = mapRef.current;
      const capa = capaRef.current!;
      capa.clearLayers();
      // Geocerca de TPR (referencia: al entrar, el viaje pasa solo a "En TPR").
      L.polygon(
        TPR.poligono.map((p) => [p.lat, p.lng] as [number, number]),
        { color: "#C9A84C", weight: 1, opacity: 0.6, fillOpacity: 0.08, dashArray: "4 4" }
      )
        .bindTooltip(TPR.nombre, { sticky: true })
        .addTo(capa);
      const linea = data.recorrido.map((p) => [p.lat, p.lng] as [number, number]);
      if (linea.length > 1) L.polyline(linea, { color: "#1E3A5F", weight: 4, opacity: 0.8 }).addTo(capa);
      const actual = data.actual ?? data.recorrido.at(-1) ?? null;
      let marcador: CircleMarker | null = null;
      if (actual) {
        marcador = L.circleMarker([actual.lat, actual.lng], {
          radius: 9,
          color: "#0F1A2E",
          weight: 3,
          fillColor: "#C9A84C",
          fillOpacity: 1,
        }).addTo(capa);
      }
      if (!centradoRef.current) {
        if (linea.length > 1) map.fitBounds(L.latLngBounds(linea), { padding: [30, 30], maxZoom: 15 });
        else if (marcador) map.setView(marcador.getLatLng(), 14);
        centradoRef.current = true;
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [data, hayPosicion]);

  // Limpieza del mapa al desmontar
  useEffect(() => {
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  const ultimaAt = data?.actual?.at ?? data?.recorrido.at(-1)?.timestamp ?? null;
  const link = data?.linkChofer ?? null;
  // wa.me solo abre el WhatsApp de quien está usando el admin con el texto armado: no envía nada solo.
  const textoWa = link
    ? `Hola! Abrí este link para compartir tu ubicación y subir la foto del EIR de este viaje: ${link}`
    : "";

  async function copiar() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* sin permiso de portapapeles */
    }
  }

  return (
    <div className="space-y-3">
      {link && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            readOnly
            value={link}
            aria-label="Link para el chofer"
            onFocus={(e) => e.currentTarget.select()}
            className="h-10 flex-1 rounded-lg border border-navy/10 bg-blanco px-3 font-mono text-xs text-navy"
          />
          <button
            type="button"
            onClick={copiar}
            className="h-10 rounded-lg border border-navy/12 bg-white px-4 text-xs font-medium text-navy-light transition-colors hover:bg-blanco"
          >
            {copiado ? "¡Copiado!" : "Copiar link"}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(textoWa)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center rounded-lg bg-[#25D366] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            Abrir en WhatsApp
          </a>
        </div>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}

      {data && !hayPosicion && (
        <p className="rounded-lg border border-dashed border-navy/15 p-6 text-center text-sm text-acero">
          El chofer todavía no compartió ubicación.
        </p>
      )}
      {!data && !error && <p className="text-xs text-acero">Cargando ubicación…</p>}

      {hayPosicion && (
        <>
          <div ref={contRef} className="relative isolate z-0 h-72 w-full rounded-lg border border-navy/8 sm:h-80" />
          {ultimaAt && (
            <p className="text-xs text-acero">
              Última posición: {fechaAR(ultimaAt)} ({haceTexto(ultimaAt)}) · {data?.recorrido.length ?? 0} puntos
            </p>
          )}
        </>
      )}
    </div>
  );
}
