import type { MetadataRoute } from "next";

// PWA instalable (sin service worker ni modo offline): abre directo en el panel.
// Íconos: generados con `node scripts/pwa-icons.mjs` a partir del isotipo.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/admin",
    name: "Oro Blanco",
    short_name: "Oro Blanco",
    description: "Panel de Oro Blanco Transporte: viajes, flota, plata y papeles.",
    lang: "es-AR",
    start_url: "/admin",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    theme_color: "#0F1A2E",
    background_color: "#F4F5F7",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
