import Link from "next/link";
import { AlarmClock, ChevronRight, ClipboardList, MapPin, MapPinOff, MessageCircleQuestion, Mic, Package, Receipt, ShieldAlert, Truck, Wallet, Wrench } from "lucide-react";
import { requireSession } from "@/lib/require-session";
import { prisma } from "@/lib/prisma";
import { resumenVencimientos } from "@/lib/vencimientos-server";
import { alertasMantenimiento } from "@/lib/mantenimiento";
import { listarCuentas } from "@/lib/cuenta-corriente";
import { wherePorFacturar } from "@/lib/facturar";
import { NO_ARCHIVADO } from "@/lib/viajes-archivo";
import { AVISO_SIN_PLATA, puedeVerPlata } from "@/lib/permisos";
import { resumenSegurosCacheado } from "@/lib/seguros-cache";
import { ESTADO_VIAJE_COLORS, ESTADO_VIAJE_LABELS } from "@/lib/constants";
import { NUEVO_VIAJE_HREF, PREGUNTAR_HREF } from "@/lib/admin-nav";
import { PageContainer } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import ViajeAvanzar from "@/components/admin/viaje-avanzar";
import { cn } from "@/lib/utils";
import { senalMasReciente } from "@/lib/dispositivos-estado";
import { formatNumeroViaje } from "@/lib/viaje-numero";

export const dynamic = "force-dynamic";

// Inicio: una sola pantalla para decidir qué hacer hoy.
//  1. Nuevo viaje (por voz).
//  2. En curso: viajes en la calle, con un botón para pasarlos al estado siguiente.
//  3. Pendiente: lo que hay que facturar, cobrar o renovar.
// Los KPIs del mes y el gráfico de facturación se mudaron a /admin/reportes.
// Sin montos: los totales en $ solo se ven en Plata (lib/permisos.ts). Acá solo cantidades que linkean a Plata.

/** Viajes "en la calle": todavía no terminaron. Los terminados van a "Por facturar". */
const EN_CURSO = ["PENDIENTE", "EN_CURSO", "EN_TPR"] as const;
const HORA = 3600_000;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function hace(d: Date, ahora: number): string {
  const min = Math.max(0, Math.round((ahora - d.getTime()) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

// Última señal del celular asignado al camión/chofer (Flota → Celulares): si es más nueva que la del
// viaje, es la que se muestra como "GPS hace X".
const ULTIMA_SENAL_CELULAR = {
  where: { activo: true, ultimaVez: { not: null } },
  orderBy: { ultimaVez: "desc" as const },
  take: 1,
  select: { ultimaVez: true, ultimaLat: true, ultimaLng: true },
};

async function getDatos(verPlata: boolean) {
  const [viajes, porFacturar, presupuestos, cuentas, vtos, mant, seguros] = await Promise.all([
    prisma.viaje.findMany({
      where: { estado: { in: [...EN_CURSO] }, ...NO_ARCHIVADO },
      select: {
        id: true, numero: true, estado: true, cliente: true, empresa: true, origen: true, destino: true, fecha: true,
        contenedorNum: true, ubicacionLat: true, ubicacionLng: true, ubicacionAt: true,
        clienteRel: { select: { nombre: true, empresa: true } },
        empleado: { select: { nombre: true, apellido: true, dispositivos: ULTIMA_SENAL_CELULAR } },
        vehiculo: { select: { patente: true, dispositivos: ULTIMA_SENAL_CELULAR } },
      },
      // Los que ya salieron primero, después los pendientes por fecha.
      orderBy: [{ fecha: "asc" }, { createdAt: "asc" }],
      take: 100,
    }),
    // Terminados (EIR recibido) sin factura emitida, ni directa ni por el puente FacturaViaje.
    // Mismo criterio que /admin/facturar (lib/facturar.ts); solo la cantidad (el total está en Plata).
    verPlata ? prisma.viaje.count({ where: wherePorFacturar() }) : Promise.resolve(0),
    prisma.viaje.count({ where: { estado: "PRESUPUESTO", ...NO_ARCHIVADO } }),
    verPlata ? listarCuentas().catch(() => null) : Promise.resolve(null),
    resumenVencimientos().catch(() => null),
    alertasMantenimiento().catch(() => []),
    // Cacheado 10 min; las rutas de documentos/vehículos/empleados/seguros lo invalidan (tag "seguros").
    resumenSegurosCacheado().catch(() => null),
  ]);
  return { viajes, porFacturar, presupuestos, cuentas, vtos, mant, seguros, ahora: Date.now() };
}

export default async function Inicio({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const session = await requireSession();
  const verPlata = puedeVerPlata(session);
  const { aviso } = await searchParams;
  const { viajes, porFacturar, presupuestos, cuentas, vtos, mant, seguros, ahora } = await getDatos(verPlata);

  const ordenEstado: Record<string, number> = { EN_TPR: 0, EN_CURSO: 1, PENDIENTE: 2 };
  const enCurso = [...viajes].sort((a, b) => ordenEstado[a.estado] - ordenEstado[b.estado]);

  // Por cobrar: clientes con saldo en cuenta corriente (solo la cantidad).
  const deudores = cuentas?.filas.filter((f) => f.saldo > 1) ?? [];

  // Vencimientos a 30 días o menos (incluye vencidos).
  const vtoItems = vtos
    ? [...vtos.choferes, ...vtos.vehiculos, vtos.empresa].flatMap((g) => g.items).filter((i) => i.dias != null && i.dias <= 30)
    : [];
  const vtoVencidos = vtoItems.filter((i) => (i.dias ?? 0) < 0).length;

  // Seguros: pólizas de vehículos vencidas + choferes sin AP vigente. Solo se muestra si hay algo.
  const segurosAlerta = seguros ? seguros.vencidos + seguros.choferesSinAP : 0;
  const segurosDetalle = seguros
    ? [
        seguros.vencidos ? `${seguros.vencidos} vencido${seguros.vencidos !== 1 ? "s" : ""}` : null,
        seguros.choferesSinAP ? `${seguros.choferesSinAP} chofer${seguros.choferesSinAP !== 1 ? "es" : ""} sin AP` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  // Por facturar y por cobrar linkean a Plata: sin permiso de Plata no se muestran.
  const contadoresPlata = verPlata
    ? [
        {
          href: "/admin/facturar",
          icon: Receipt,
          label: "Por facturar",
          valor: porFacturar,
          detalle: porFacturar ? plural(porFacturar, "viaje por facturar", "viajes por facturar") : "Nada pendiente",
          alerta: porFacturar > 0,
        },
        {
          href: "/admin/cuenta-corriente",
          icon: Wallet,
          label: "Por cobrar",
          valor: cuentas ? deudores.length : "—",
          detalle: cuentas
            ? deudores.length
              ? plural(deudores.length, "cliente con saldo", "clientes con saldo")
              : "Todo cobrado"
            : "No se pudo calcular",
          alerta: deudores.length > 0,
        },
      ]
    : [];

  const contadores = [
    ...contadoresPlata,
    {
      href: "/admin/vencimientos",
      icon: AlarmClock,
      label: "Vencimientos",
      valor: vtos ? vtoItems.length : "—",
      detalle: vtos ? (vtoVencidos ? `${vtoVencidos} ya vencido${vtoVencidos !== 1 ? "s" : ""}` : "próximos 30 días") : "No se pudo calcular",
      alerta: vtoVencidos > 0,
    },
    ...(segurosAlerta > 0
      ? [{ href: "/admin/flota/seguros", icon: ShieldAlert, label: "Seguros", valor: segurosAlerta, detalle: segurosDetalle, alerta: true }]
      : []),
    ...(mant.length
      ? [{ href: "/admin/mantenimiento", icon: Wrench, label: "Mantenimiento", valor: mant.length, detalle: "service / controles", alerta: mant.some((m) => m.estado === "vencido") }]
      : []),
    ...(presupuestos
      ? [{ href: "/admin/presupuestos", icon: ClipboardList, label: "Presupuestos", valor: presupuestos, detalle: "sin confirmar", alerta: false }]
      : []),
  ];

  return (
    <PageContainer className="max-w-3xl space-y-6 sm:space-y-8">
      {aviso === AVISO_SIN_PLATA && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Tu cuenta no tiene acceso a la sección Plata.
        </p>
      )}
      {/* 1. Nuevo viaje */}
      <Link
        href={NUEVO_VIAJE_HREF}
        className="flex items-center gap-4 rounded-2xl bg-navy p-4 text-white shadow-[var(--shadow-card)] transition-colors hover:bg-navy-light sm:p-5"
      >
        <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-oro text-navy">
          <Mic className="size-8" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-heading text-3xl font-bold leading-none tracking-tight">Nuevo viaje</span>
          <span className="mt-1 block text-sm text-white/65">Decilo como en WhatsApp: «3 fletes a Córdoba, 1.400.000 cada uno»</span>
        </span>
        <ChevronRight className="size-6 shrink-0 text-oro" aria-hidden />
      </Link>
      <Link
        href={PREGUNTAR_HREF}
        className="-mt-3 inline-flex items-center gap-1.5 rounded-full border border-navy/12 bg-white px-3 py-1.5 text-sm font-medium text-navy-light hover:border-oro hover:text-navy sm:-mt-5"
      >
        <MessageCircleQuestion className="size-4 text-oro-dark" aria-hidden /> Preguntar
      </Link>

      {/* 2. En curso */}
      <section aria-labelledby="h-en-curso">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="h-en-curso" className="font-heading text-2xl font-bold text-navy">
            En curso <span className="text-acero/60">{enCurso.length}</span>
          </h2>
          <Link href="/admin/operaciones" className="text-sm font-medium text-navy-light hover:underline">
            Tablero
          </Link>
        </div>
        {enCurso.length === 0 ? (
          <div className="card-ob p-5 text-center text-acero">No hay viajes en la calle.</div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {enCurso.map((v) => {
              const cliente = v.clienteRel ? v.clienteRel.empresa?.trim() || v.clienteRel.nombre : v.empresa?.trim() || v.cliente;
              const chofer = v.empleado ? [v.empleado.nombre, v.empleado.apellido].filter(Boolean).join(" ") : null;
              const enLaCalle = v.estado !== "PENDIENTE";
              const senal = [v.vehiculo?.dispositivos[0], v.empleado?.dispositivos[0]].reduce(
                (m, x) => (x ? senalMasReciente(m, { at: x.ultimaVez, lat: x.ultimaLat, lng: x.ultimaLng }) : m),
                { at: v.ubicacionAt, lat: v.ubicacionLat, lng: v.ubicacionLng }
              );
              const gpsViejo = enLaCalle && (!senal.at || ahora - senal.at.getTime() > 2 * HORA);
              const mapa = senal.lat != null && senal.lng != null ? `https://maps.google.com/?q=${senal.lat},${senal.lng}` : null;
              return (
                <li key={v.id} className="card-ob flex min-w-0 flex-col p-4">
                  <div className="flex items-start gap-2">
                    <Link href={`/admin/viajes/${v.id}`} className="min-w-0 flex-1">
                      <span className="block truncate text-lg font-bold text-navy">{cliente}</span>
                      <span className="block truncate text-base text-navy-light">
                        <span className="font-mono text-sm font-semibold text-acero">{formatNumeroViaje(v.numero)}</span> · {v.origen} → {v.destino}
                      </span>
                    </Link>
                    <Pill className={cn("shrink-0", ESTADO_VIAJE_COLORS[v.estado])}>{ESTADO_VIAJE_LABELS[v.estado]}</Pill>
                  </div>
                  <div className="mt-2 space-y-1 text-sm text-acero [&_svg]:size-4 [&_svg]:shrink-0">
                    <p className="flex items-center gap-1.5 truncate">
                      <Truck aria-hidden />
                      <span className={cn("truncate", !chofer && "text-red-600")}>
                        {[chofer ?? "Sin chofer", v.vehiculo?.patente].filter(Boolean).join(" · ")}
                      </span>
                    </p>
                    {v.contenedorNum && (
                      <p className="flex items-center gap-1.5 font-mono">
                        <Package aria-hidden /> {v.contenedorNum}
                      </p>
                    )}
                    {enLaCalle &&
                      (senal.at ? (
                        <p className={cn("flex items-center gap-1.5", gpsViejo && "text-red-600")}>
                          <MapPin aria-hidden />
                          {mapa ? (
                            <a href={mapa} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                              GPS {hace(senal.at, ahora)}
                            </a>
                          ) : (
                            <>GPS {hace(senal.at, ahora)}</>
                          )}
                        </p>
                      ) : (
                        <p className="flex items-center gap-1.5 text-red-600">
                          <MapPinOff aria-hidden /> Sin GPS
                        </p>
                      ))}
                  </div>
                  <ViajeAvanzar id={v.id} estado={v.estado} conContenedor={!!v.contenedorNum} className="mt-auto pt-3" />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 3. Pendiente */}
      <section aria-labelledby="h-pendiente">
        <h2 id="h-pendiente" className="mb-3 font-heading text-2xl font-bold text-navy">
          Pendiente
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {contadores.map((c) => (
            <Link key={c.href} href={c.href} className="card-ob flex flex-col p-4 transition-shadow hover:shadow-md active:scale-[0.99]">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-acero">
                <c.icon className="size-4 text-oro-dark" aria-hidden /> {c.label}
              </span>
              <span className={cn("mt-1 font-heading text-4xl font-bold tabular-nums", c.alerta ? "text-navy" : "text-acero/50")}>
                {c.valor}
              </span>
              <span className={cn("text-sm", c.alerta && (c.href === "/admin/vencimientos" || c.href === "/admin/flota/seguros") ? "font-semibold text-red-600" : "text-acero")}>
                {c.detalle}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </PageContainer>
  );
}
