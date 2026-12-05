import type { Metadata, Viewport } from "next";

// App del celular de la flota (lo que abre el ícono "OB Chofer"). Manifest propio con start_url
// /celular (el del admin, app/manifest.ts, abre /admin).
export const viewport: Viewport = { themeColor: "#0F1A2E", width: "device-width", initialScale: 1, viewportFit: "cover" };

export const metadata: Metadata = {
  title: "OB Chofer",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  manifest: "/celular/manifest.webmanifest",
  appleWebApp: { capable: true, title: "OB Chofer", statusBarStyle: "black-translucent" },
};

// Chrome dispara beforeinstallprompt una sola vez y temprano (antes de que hidrate React): lo guardamos.
const CAPTURAR_INSTALACION = `window.__obBip=null;window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__obBip=e;window.dispatchEvent(new Event("ob-bip"))});`;

export default function CelularLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-[#0F1A2E] px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-white antialiased">
      <script dangerouslySetInnerHTML={{ __html: CAPTURAR_INSTALACION }} />
      <div className="mx-auto max-w-md">
        <header className="mb-5 flex items-center gap-3 border-b border-[#C9A84C]/25 pb-4">
          <div className="flex size-10 items-center justify-center rounded-xl bg-[#C9A84C] text-lg font-black text-[#0F1A2E]" aria-hidden>
            OB
          </div>
          <div>
            <div className="text-lg font-bold leading-tight tracking-wide">ORO BLANCO</div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-[#C9A84C]">Celular del camión</div>
          </div>
        </header>
        {children}
      </div>
    </main>
  );
}
