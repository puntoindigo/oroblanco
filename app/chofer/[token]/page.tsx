import type { Metadata } from "next";
import { viajePorToken } from "@/lib/tracking";
import ChoferClient from "./chofer-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Oro Blanco · Viaje",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ChoferPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const viaje = await viajePorToken(token);

  return (
    <main className="min-h-screen bg-[#0F1A2E] text-white px-4 py-6">
      <div className="max-w-md mx-auto">
        <div className="mb-6">
          <div className="font-bold text-lg leading-tight">ORO BLANCO</div>
          <div className="text-[#C9A84C] text-[10px] tracking-widest uppercase">Transporte y logística</div>
        </div>
        {viaje ? (
          <ChoferClient
            token={token}
            origen={viaje.origen}
            destino={viaje.destino}
            contenedor={viaje.contenedorNum}
          />
        ) : (
          <div className="bg-white/5 border border-white/10 rounded-xl p-6 text-center">
            <div className="text-3xl mb-2">⛔</div>
            <h1 className="font-bold text-lg mb-1">Link inválido o vencido</h1>
            <p className="text-white/60 text-sm">Pedile a la oficina un link nuevo para este viaje.</p>
          </div>
        )}
      </div>
    </main>
  );
}
