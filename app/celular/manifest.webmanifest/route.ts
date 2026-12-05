import { NextRequest, NextResponse } from "next/server";
import { normalizarCodigo } from "@/lib/dispositivos-calculo";

/**
 * GET /celular/manifest.webmanifest — manifest de la app del celular (id y scope /celular, así se
 * instala aparte del admin). Con ?alta=CODIGO el ícono abre el alta pendiente: en iPhone la app
 * instalada no comparte datos con Safari, así que el canje del código tiene que pasar adentro de la app.
 */
export function GET(req: NextRequest) {
  const codigo = normalizarCodigo(req.nextUrl.searchParams.get("alta"));
  const manifest = {
    id: "/celular",
    name: "Oro Blanco · Chofer",
    short_name: "OB Chofer",
    description: "Celular del camión: viaje actual, ubicación y fotos de EIR y pesadas.",
    lang: "es-AR",
    start_url: codigo ? `/celular/alta/${codigo}` : "/celular",
    scope: "/celular",
    display: "standalone",
    orientation: "portrait",
    theme_color: "#0F1A2E",
    background_color: "#0F1A2E",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return NextResponse.json(manifest, {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "no-store" },
  });
}
