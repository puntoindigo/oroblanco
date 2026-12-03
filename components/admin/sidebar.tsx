"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Globe, Keyboard, LogOut, Menu, X } from "lucide-react";
import OBIsotipo from "@/components/OBIsotipo";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { ADMIN_NAV, isNavActive, navForPath } from "@/lib/admin-nav";
import { cn } from "@/lib/utils";

function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <Link href="/admin" onClick={onClick} className="flex items-center gap-2.5">
      <OBIsotipo size={30} />
      <div>
        <div className="font-heading text-[15px] font-bold leading-tight tracking-wide text-white">ORO BLANCO</div>
        <div className="text-[9px] uppercase leading-none tracking-[0.22em] text-oro">Panel de gestión</div>
      </div>
    </Link>
  );
}

export default function AdminSidebar({
  userEmail,
  userName,
  userPicture,
}: {
  userEmail?: string;
  userName?: string;
  userPicture?: string;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const { setHelpOpen } = useAdminKeyboardContext();

  const logoutUrl = "/api/auth/logout";
  const current = navForPath(pathname);

  // Cerrar el menú móvil al navegar (incluye navegación por atajos de teclado).
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    if (mobileOpen) setMobileOpen(false);
  }

  // Bloquear el scroll del fondo con el menú abierto + Escape para cerrar.
  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  const close = () => setMobileOpen(false);

  const sidebarContent = (
    <>
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
        <Brand onClick={close} />
        <button
          onClick={close}
          className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white md:hidden"
          aria-label="Cerrar menú"
        >
          <X className="size-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Menú principal">
        {ADMIN_NAV.map((section) => (
          <div key={section.id} className="mb-5 last:mb-0">
            <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">
              {section.label}
            </div>
            <ul className="space-y-0.5">
              {section.items.map(({ href, label, icon: Icon, key }) => {
                const active = isNavActive(href, pathname);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={close}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
                        active
                          ? "bg-oro font-semibold text-navy shadow-sm"
                          : "text-white/70 hover:bg-white/8 hover:text-white"
                      )}
                    >
                      <Icon className={cn("size-4 shrink-0", active ? "text-navy" : "text-oro/80 group-hover:text-oro")} aria-hidden />
                      <span className="flex-1 truncate">{label}</span>
                      {key && (
                        <kbd
                          className={cn(
                            "hidden h-5 w-5 items-center justify-center rounded border font-mono text-[10px] font-bold md:inline-flex",
                            active ? "border-navy/25 bg-navy/10 text-navy/60" : "border-white/15 bg-white/5 text-white/45"
                          )}
                        >
                          {key}
                        </kbd>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-0.5 border-t border-white/10 px-3 py-3">
        {userEmail && (
          <div className="flex items-center gap-2.5 px-3 py-2">
            {userPicture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={userPicture} alt="" className="h-7 w-7 rounded-full ring-1 ring-oro/40" />
            ) : (
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-oro text-xs font-bold text-navy">
                {(userName ?? userEmail)[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-white/80">{userName ?? userEmail}</div>
              {userName && <div className="truncate text-[10px] text-white/40">{userEmail}</div>}
            </div>
          </div>
        )}
        <Link
          href="/"
          target="_blank"
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs text-white/55 transition-colors hover:bg-white/5 hover:text-white/85"
        >
          <Globe className="size-4" aria-hidden /> Ver sitio
        </Link>
        <button
          onClick={() => setHelpOpen(true)}
          className="hidden w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs text-white/55 transition-colors hover:bg-white/5 hover:text-white/85 md:flex"
        >
          <Keyboard className="size-4" aria-hidden />
          <span className="flex-1 text-left">Atajos de teclado</span>
          <kbd className="inline-flex h-5 w-5 items-center justify-center rounded border border-white/10 bg-white/5 font-mono text-[10px] font-bold text-white/35">
            ?
          </kbd>
        </button>
        <button
          onClick={() => setConfirmLogout(true)}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs text-white/55 transition-colors hover:bg-white/5 hover:text-white/85"
        >
          <LogOut className="size-4" aria-hidden /> Cerrar sesión
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* ── Header móvil ── */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 border-b border-white/10 bg-navy px-3 md:hidden">
        <button
          onClick={() => setMobileOpen(true)}
          className="rounded-md p-2 text-white/85 hover:bg-white/10 hover:text-white"
          aria-label="Abrir menú"
          aria-expanded={mobileOpen}
        >
          <Menu className="size-5" />
        </button>
        <Link href="/admin" className="flex min-w-0 items-center gap-2">
          <OBIsotipo size={26} />
          <span className="font-heading text-sm font-bold tracking-wide text-white">ORO BLANCO</span>
        </Link>
        {current && (
          <span className="ml-auto max-w-[45%] truncate rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-oro">
            {current.item.label}
          </span>
        )}
      </header>

      {/* ── Modal confirmación logout ── */}
      {confirmLogout && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setConfirmLogout(false)} />
          <div className="relative w-full max-w-xs rounded-xl bg-white p-6 text-center shadow-xl">
            <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-oro/15 text-[#9C7F2E]">
              <LogOut className="size-5" />
            </div>
            <h3 className="mb-1 text-base font-bold text-navy">¿Cerrar sesión?</h3>
            <p className="mb-5 text-sm text-acero">Vas a salir del panel de administración.</p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmLogout(false)}
                className="flex-1 rounded-lg border border-gray-200 py-2 text-sm text-acero transition-colors hover:bg-gray-50"
              >
                Cancelar
              </button>
              <a
                href={logoutUrl}
                className="flex-1 rounded-lg bg-navy py-2 text-sm font-semibold text-white transition-colors hover:bg-navy-light"
              >
                Salir
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ── Fondo del menú móvil ── */}
      {mobileOpen && <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={close} aria-hidden />}

      {/* ── Sidebar: drawer en móvil, columna fija en escritorio ── */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-navy transition-transform duration-200 ease-in-out",
          "md:sticky md:top-0 md:z-auto md:h-screen md:w-60 md:max-w-none md:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        )}
        aria-label="Navegación del panel"
      >
        {sidebarContent}
      </aside>
    </>
  );
}
