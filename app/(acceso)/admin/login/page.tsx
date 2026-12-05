import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getRawSession, getSession } from "@/lib/session";
import { appBaseUrl, hostDe } from "@/lib/app-url";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  // Esta página vive fuera de app/admin/layout.tsx (que redirige acá sin sesión): si no, loop infinito.
  // Solo se va al admin con sesión válida Y autorizada; con cookie válida de otra cuenta del ecosistema
  // se muestra "no autorizada" (ir a /admin la mandaría de vuelta acá).
  if (await getSession()) redirect("/admin");
  const sinPermiso = !!(await getRawSession());

  const { error } = await searchParams;
  const isUnauthorized = error === "unauthorized" || sinPermiso;
  const isSsoError = error === "sso";

  const appUrl = appBaseUrl(hostDe((await headers()).get("host")));
  const accountsUrl =
    process.env.ACCOUNTS_URL ?? "https://accounts.puntoindigo.com";
  const loginUrl = `${accountsUrl}/login?redirect=${encodeURIComponent(appUrl + "/admin")}`;

  return (
    <div className="min-h-screen bg-[#0F1A2E] flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 mb-2">
            <div className="w-10 h-10 rounded-lg bg-[#C9A84C] flex items-center justify-center font-bold text-[#0F1A2E] text-sm">
              OB
            </div>
            <div className="text-left">
              <div className="text-white font-bold tracking-wide text-lg leading-tight">
                ORO BLANCO
              </div>
              <div className="text-[#C9A84C] text-[10px] tracking-widest uppercase">
                Panel de administración
              </div>
            </div>
          </div>
        </div>

        {isUnauthorized && (
          <div className="mb-4 bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3 text-red-400 text-sm text-center">
            Tu cuenta no está autorizada para este panel. Pedile acceso al administrador.
          </div>
        )}

        {isSsoError && (
          <div className="mb-4 bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-3 text-amber-300 text-sm text-center">
            No se pudo completar el inicio de sesión (el enlace venció o ya se usó). Probá de nuevo.
          </div>
        )}

        <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
          <a
            href={loginUrl}
            className="w-full flex items-center justify-center gap-3 bg-white text-gray-700 font-semibold py-3 px-4 rounded-lg hover:bg-gray-50 transition-colors text-sm"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            Continuar con cuenta de Punto Indigo
          </a>
        </div>

        <p className="text-center text-white/30 text-xs mt-4">
          Solo cuentas autorizadas por el administrador
        </p>
      </div>
    </div>
  );
}
