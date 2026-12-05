import type { Metadata, Viewport } from "next";
import { viajePorToken } from "@/lib/tracking";
import ChoferClient from "./chofer-client";

export const dynamic = "force-dynamic";

export const viewport: Viewport = { themeColor: "#0F1A2E", width: "device-width", initialScale: 1 };

export const metadata: Metadata = {
  title: "Oro Blanco · Viaje",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ChoferPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const viaje = await viajePorToken(token);

  return (
    <main className="min-h-dvh bg-[#0F1A2E] px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-white antialiased">
      <div className="mx-auto max-w-md">
        <header className="mb-5 flex items-center gap-3 border-b border-[#C9A84C]/25 pb-4">
          <div className="flex size-10 items-center justify-center rounded-xl bg-[#C9A84C] text-lg font-black text-[#0F1A2E]" aria-hidden>
            OB
          </div>
          <div>
            <div className="text-lg font-bold leading-tight tracking-wide">ORO BLANCO</div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-[#C9A84C]">Transporte y logística</div>
          </div>
        </header>
        {viaje ? (
          <ChoferClient
            token={token}
            numero={viaje.numero}
            origen={viaje.origen}
            destino={viaje.destino}
            contenedor={viaje.contenedorNum}
          />
        ) : (
          <div className="rounded-2xl border border-red-400/30 bg-red-500/10 p-6 text-center">
            <h1 className="mb-2 text-xl font-bold">Este link no funciona</h1>
            <p className="text-base text-white/70">Puede que el viaje ya esté cerrado. Pedile a la oficina un link nuevo.</p>
          </div>
        )}
      </div>
    </main>
  );
}
