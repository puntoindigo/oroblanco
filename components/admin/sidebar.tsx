"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Globe, Keyboard, LogOut, Mic, X } from "lucide-react";
import OBIsotipo from "@/components/OBIsotipo";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { ADMIN_NAV, INICIO_ITEM, NUEVO_VIAJE_HREF, isNavActive, navForPath, type NavSection } from "@/lib/admin-nav";
import { cn } from "@/lib/utils";

// Navegación del admin.
// - Escritorio (md+): columna lateral simple con las 4 secciones.
// - Celular: header fino arriba (logo → Inicio, pestañas de la sección actual) y barra inferior fija
//   con las 4 secciones + botón central de micrófono (Nuevo viaje por voz).

type User = { userEmail?: string; userName?: string; userPicture?: string };

const LOGOUT_URL = "/api/auth/logout";

function Avatar({ userEmail, userName, userPicture, size = 28 }: User & { size?: number }) {
  if (userPicture) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={userPicture} alt="" width={size} height={size} className="rounded-full ring-1 ring-oro/40" />;
  }
  return (
    <span
      style={{ width: size, height: size }}
      className="flex items-center justify-center rounded-full bg-oro text-xs font-bold text-navy"
    >
      {(userName ?? userEmail ?? "?")[0].toUpperCase()}
    </span>
  );
}

function LogoutConfirm({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onCancel} />
      <div className="relative w-full max-w-xs rounded-2xl bg-white p-6 text-center shadow-xl">
        <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-oro/15 text-oro-dark">
          <LogOut className="size-5" />
        </div>
        <h3 className="mb-1 text-base font-bold text-navy">¿Cerrar sesión?</h3>
        <p className="mb-5 text-sm text-acero">Vas a salir del panel.</p>
        <div className="flex gap-2">
          <button onClick={onCancel} className="h-11 flex-1 rounded-xl border border-linea text-sm text-acero hover:bg-fondo">
            Cancelar
          </button>
          <a href={LOGOUT_URL} className="flex h-11 flex-1 items-center justify-center rounded-xl bg-navy text-sm font-semibold text-white hover:bg-navy-light">
            Salir
          </a>
        </div>
      </div>
    </div>
  );
}

// ── Escritorio ───────────────────────────────────────────────────────────────

export default function AdminSidebar(user: User) {
  const pathname = usePathname();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const { setHelpOpen } = useAdminKeyboardContext();
  const inicioActivo = pathname === "/admin";

  return (
    <>
      {confirmLogout && <LogoutConfirm onCancel={() => setConfirmLogout(false)} />}
      <aside
        className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-navy md:flex"
        aria-label="Navegación del panel"
      >
        <div className="flex h-16 shrink-0 items-center border-b border-white/10 px-4">
          <Link href="/admin" className="flex items-center gap-2.5">
            <OBIsotipo size={30} />
            <span className="font-heading text-[15px] font-bold leading-tight tracking-wide text-white">ORO BLANCO</span>
          </Link>
        </div>

        <div className="px-3 pt-4">
          <Link
            href={NUEVO_VIAJE_HREF}
            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-oro text-sm font-bold text-navy transition-colors hover:bg-oro-light"
          >
            <Mic className="size-4" aria-hidden /> Nuevo viaje
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Menú principal">
          <Link
            href="/admin"
            aria-current={inicioActivo ? "page" : undefined}
            className={cn(
              "mb-4 flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
              inicioActivo ? "bg-white/10 font-semibold text-white" : "text-white/75 hover:bg-white/8 hover:text-white"
            )}
          >
            <INICIO_ITEM.icon className="size-4 text-oro" aria-hidden />
            <span className="flex-1">Inicio</span>
            <Kbd k={INICIO_ITEM.key} />
          </Link>
          {ADMIN_NAV.map((section) => (
            <div key={section.id} className="mb-4 last:mb-0">
              <div className="mb-1 flex items-center gap-2 px-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-oro/80">
                <section.icon className="size-3.5" aria-hidden /> {section.label}
              </div>
              <ul>
                {section.items.map(({ href, label, key }) => {
                  const active = isNavActive(href, pathname);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2 rounded-lg py-1.5 pr-3 pl-8 text-sm transition-colors",
                          active ? "bg-oro font-semibold text-navy" : "text-white/70 hover:bg-white/8 hover:text-white"
                        )}
                      >
                        <span className="flex-1 truncate">{label}</span>
                        <Kbd k={key} active={active} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="shrink-0 space-y-0.5 border-t border-white/10 px-3 py-3">
          {user.userEmail && (
            <div className="flex items-center gap-2.5 px-3 py-2">
              <Avatar {...user} />
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-white/80">{user.userName ?? user.userEmail}</div>
                {user.userName && <div className="truncate text-[10px] text-white/40">{user.userEmail}</div>}
              </div>
            </div>
          )}
          <FooterLink href="/" icon={Globe} label="Ver sitio" />
          <button onClick={() => setHelpOpen(true)} className={footerCls}>
            <Keyboard className="size-4" aria-hidden />
            <span className="flex-1 text-left">Atajos de teclado</span>
            <Kbd k="?" />
          </button>
          <button onClick={() => setConfirmLogout(true)} className={footerCls}>
            <LogOut className="size-4" aria-hidden /> Cerrar sesión
          </button>
        </div>
      </aside>
    </>
  );
}

const footerCls =
  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs text-white/55 transition-colors hover:bg-white/5 hover:text-white/85";

function FooterLink({ href, icon: Icon, label }: { href: string; icon: typeof Globe; label: string }) {
  return (
    <Link href={href} target="_blank" className={footerCls}>
      <Icon className="size-4" aria-hidden /> {label}
    </Link>
  );
}

function Kbd({ k, active }: { k: string; active?: boolean }) {
  if (!k) return null;
  return (
    <kbd
      className={cn(
        "inline-flex h-5 w-5 items-center justify-center rounded border font-mono text-[10px] font-bold",
        active ? "border-navy/25 bg-navy/10 text-navy/60" : "border-white/15 bg-white/5 text-white/40"
      )}
    >
      {k}
    </kbd>
  );
}

// ── Celular: header + pestañas de la sección ─────────────────────────────────

export function AdminMobileHeader(user: User) {
  const pathname = usePathname();
  const current = navForPath(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  // Cerrar el menú al navegar.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    if (menuOpen) setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <div className="sticky top-0 z-30 md:hidden">
      <header className="flex h-14 items-center gap-3 bg-navy px-4">
        {/* La marca siempre visible; la sección va como texto secundario (entra en 360px). */}
        <Link href="/admin" className="flex min-w-0 items-center gap-2" aria-label="Oro Blanco, inicio">
          <OBIsotipo size={26} />
          <span className="shrink-0 whitespace-nowrap font-heading text-lg font-bold tracking-wide text-white">ORO BLANCO</span>
        </Link>
        {current && (
          <span className="min-w-0 truncate border-l border-white/20 pl-3 text-sm font-medium text-white/70">
            {current.section.label}
          </span>
        )}
        <button
          onClick={() => setMenuOpen((v) => !v)}
          className="ml-auto rounded-full p-1"
          aria-label="Cuenta"
          aria-expanded={menuOpen}
        >
          <Avatar {...user} size={30} />
        </button>
      </header>

      {current && current.section.items.length > 1 && <SectionTabs section={current.section} pathname={pathname} />}

      {menuOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} aria-hidden />
          <div className="absolute top-14 right-3 z-50 w-64 rounded-2xl border border-linea bg-white p-2 shadow-xl">
            {user.userEmail && (
              <div className="flex items-center justify-between gap-2 border-b border-linea px-3 pt-1 pb-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-navy">{user.userName ?? user.userEmail}</div>
                  {user.userName && <div className="truncate text-xs text-acero">{user.userEmail}</div>}
                </div>
                <button onClick={() => setMenuOpen(false)} className="rounded-md p-1 text-acero" aria-label="Cerrar">
                  <X className="size-4" />
                </button>
              </div>
            )}
            <Link href="/" target="_blank" className="flex h-11 items-center gap-2.5 rounded-xl px-3 text-sm text-navy hover:bg-fondo">
              <Globe className="size-4 text-acero" aria-hidden /> Ver sitio
            </Link>
            <button
              onClick={() => {
                setMenuOpen(false);
                setConfirmLogout(true);
              }}
              className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm text-navy hover:bg-fondo"
            >
              <LogOut className="size-4 text-acero" aria-hidden /> Cerrar sesión
            </button>
          </div>
        </>
      )}
      {confirmLogout && <LogoutConfirm onCancel={() => setConfirmLogout(false)} />}
    </div>
  );
}

function SectionTabs({ section, pathname }: { section: NavSection; pathname: string }) {
  return (
    <nav
      aria-label={`Páginas de ${section.label}`}
      className="flex gap-1.5 overflow-x-auto border-b border-linea bg-white/95 px-4 py-2 backdrop-blur [scrollbar-width:none]"
    >
      {section.items.map(({ href, label }) => {
        const active = isNavActive(href, pathname);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-navy text-white" : "bg-fondo text-acero"
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

// ── Celular: barra inferior fija ─────────────────────────────────────────────

export function AdminBottomNav() {
  const pathname = usePathname();
  const current = navForPath(pathname);
  const micActivo = current?.item.href === NUEVO_VIAJE_HREF;
  const [izq, der] = [ADMIN_NAV.slice(0, 2), ADMIN_NAV.slice(2)];

  const tab = (s: NavSection) => {
    const active = !micActivo && current?.section.id === s.id;
    return (
      <Link
        key={s.id}
        href={s.home}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold",
          active ? "text-navy" : "text-acero/80"
        )}
      >
        <span className={cn("flex h-7 w-12 items-center justify-center rounded-full", active && "bg-oro/20")}>
          <s.icon className={cn("size-5", active ? "text-navy" : "text-acero/80")} aria-hidden />
        </span>
        {s.label}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Secciones"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-linea bg-white pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-float)] md:hidden"
    >
      <div className="flex h-[var(--admin-bottom-nav)] items-stretch">
        {izq.map(tab)}
        <div className="flex w-20 shrink-0 items-start justify-center">
          <Link
            href={NUEVO_VIAJE_HREF}
            aria-label="Nuevo viaje por voz"
            className={cn(
              "-mt-5 flex size-16 items-center justify-center rounded-full border-4 border-white shadow-lg transition-transform active:scale-95",
              micActivo ? "bg-navy text-oro" : "bg-oro text-navy"
            )}
          >
            <Mic className="size-7" aria-hidden />
          </Link>
        </div>
        {der.map(tab)}
      </div>
    </nav>
  );
}
