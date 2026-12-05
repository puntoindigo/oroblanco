import Link from "next/link";
import { redirect } from "next/navigation";
import { FileText, Inbox, MessageCircle, Percent, Phone, Plus, Tags, Timer } from "lucide-react";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { elegirTarifa, metricasPresupuestos } from "@/lib/tarifas-calculo";
import { tarifasActivas } from "@/lib/tarifas";
import { antiguedad, linkWhatsApp } from "@/lib/presupuestos";
import { clienteLabel } from "@/lib/utils";
import { fechaAR } from "@/lib/imagen-cliente";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { TableShell, rowCls, tableCls, tbodyCls, tdCls, TableHead } from "@/components/ui/table-shell";

export const dynamic = "force-dynamic";

const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

/** Inicio del mes actual en hora de Argentina. */
function inicioMesAR(): Date {
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  return new Date(`${hoy.slice(0, 7)}-01T00:00:00-03:00`);
}

function horasLegibles(h: number | null): string {
  if (h === null) return "—";
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h.toFixed(1).replace(".", ",")} h`;
  return `${(h / 24).toFixed(1).replace(".", ",")} d`;
}

export default async function PresupuestosPage() {
  const s = await getSession();
  if (!s) redirect("/admin/login");

  const desde = inicioMesAR();
  const [abiertos, delMes, tarifas] = await Promise.all([
    prisma.viaje.findMany({
      where: { estado: "PRESUPUESTO", archivado: false },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, createdAt: true, cliente: true, empresa: true, clienteTel: true, clienteEmail: true,
        origen: true, destino: true, tipoCarga: true, tipoContenedor: true, pesoVgm: true,
        precio: true, precioConIva: true, respondidoAt: true, trackingToken: true, fechaSolicitud: true,
      },
      take: 500,
    }),
    // Presupuestos del mes: los abiertos y los que pasaron por la bandeja (tienen respondidoAt).
    prisma.viaje.findMany({
      where: {
        createdAt: { gte: desde },
        OR: [{ estado: "PRESUPUESTO" }, { respondidoAt: { not: null } }],
      },
      select: { estado: true, createdAt: true, respondidoAt: true },
    }),
    tarifasActivas(),
  ]);

  const m = metricasPresupuestos(delMes);
  const ahora = new Date();
  const sinResponder = abiertos.filter((p) => !p.respondidoAt).length;

  return (
    <PageContainer>
      <PageHeader
        title="Presupuestos"
        description={`${abiertos.length} abierto${abiertos.length !== 1 ? "s" : ""} · ${sinResponder} sin cotizar`}
        actions={
          <>
            <ActionLink href="/admin/presupuestos/tarifas" variant="secondary">
              <Tags aria-hidden /> Tarifario
            </ActionLink>
            <ActionLink href="/admin/viajes/nuevo">
              <Plus aria-hidden /> Cargar a mano
            </ActionLink>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Del mes" value={m.total} hint={`${m.abiertos} abiertos`} icon={FileText} tone="dark" />
        <StatCard
          label="Conversión"
          value={m.tasa === null ? "—" : `${Math.round(m.tasa * 100)}%`}
          hint={`${m.convertidos} confirmados · ${m.descartados} descartados`}
          icon={Percent}
        />
        <StatCard label="Tiempo de respuesta" value={horasLegibles(m.horasRespuesta)} hint="promedio hasta cotizar (mes)" icon={Timer} />
        <StatCard
          label="Sin cotizar"
          value={sinResponder}
          hint="abiertos sin precio cargado"
          icon={Inbox}
          tone={sinResponder ? "negative" : "default"}
        />
      </div>

      {abiertos.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No hay presupuestos abiertos"
          description="Los pedidos del formulario del sitio y los viajes cargados en estado Presupuesto aparecen acá."
        />
      ) : (
        <TableShell footer="Precio sugerido según el tarifario vigente. Los contactos se abren en tu teléfono / WhatsApp: el sistema no envía nada.">
          <table className={tableCls}>
            <TableHead
              headers={[
                "Recibido",
                "Cliente",
                "Recorrido",
                { label: "Carga", className: "hidden md:table-cell" },
                { label: "Contacto", className: "hidden sm:table-cell" },
                { label: "Precio", className: "text-right" },
              ]}
            />
            <tbody className={tbodyCls}>
              {abiertos.map((p) => {
                const sug = p.precio === null
                  ? elegirTarifa(tarifas, {
                      origen: p.origen, destino: p.destino, tipoContenedor: p.tipoContenedor,
                      tipoCarga: p.tipoCarga, fecha: p.fechaSolicitud ?? ahora,
                    })
                  : null;
                const horas = (ahora.getTime() - p.createdAt.getTime()) / 3_600_000;
                const wa = linkWhatsApp(p.clienteTel);
                const href = `/admin/presupuestos/${p.id}`;
                return (
                  <tr key={p.id} className={rowCls()}>
                    <td className={tdCls}>
                      <Link href={href} className="block">
                        <span className={horas > 2 && !p.respondidoAt ? "font-semibold text-red-600" : "text-navy"}>
                          {antiguedad(p.createdAt, ahora)}
                        </span>
                        <span className="block text-xs text-acero">{fechaAR(p.createdAt)}</span>
                      </Link>
                    </td>
                    <td className={tdCls}>
                      <Link href={href} className="block font-medium text-navy hover:underline">
                        {clienteLabel({ nombre: p.cliente, empresa: p.empresa })}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        <Pill tone={p.trackingToken ? "neutral" : "oro"}>{p.trackingToken ? "Manual" : "Web"}</Pill>
                        {p.respondidoAt && <Pill tone="success">Cotizado</Pill>}
                      </div>
                    </td>
                    <td className={tdCls}>
                      <span className="text-navy">{p.origen}</span>
                      <span className="text-acero"> → </span>
                      <span className="text-navy">{p.destino}</span>
                    </td>
                    <td className={`${tdCls} hidden md:table-cell`}>
                      <span className="text-navy">{p.tipoCarga}</span>
                      <span className="block text-xs text-acero">
                        {[p.tipoContenedor, p.pesoVgm ? `${p.pesoVgm.toLocaleString("es-AR")} kg` : null].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </td>
                    <td className={`${tdCls} hidden sm:table-cell`}>
                      {p.clienteTel ? (
                        <div className="flex items-center gap-2">
                          <a href={`tel:${p.clienteTel.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 text-navy-light hover:underline">
                            <Phone className="size-3.5" aria-hidden /> {p.clienteTel}
                          </a>
                          {wa && (
                            <a href={wa} target="_blank" rel="noopener noreferrer" className="text-green-700 hover:text-green-800" title="Abrir chat en tu WhatsApp">
                              <MessageCircle className="size-4" aria-label="Abrir WhatsApp" />
                            </a>
                          )}
                        </div>
                      ) : (
                        <span className="text-acero">—</span>
                      )}
                      {p.clienteEmail && <span className="block max-w-48 truncate text-xs text-acero">{p.clienteEmail}</span>}
                    </td>
                    <td className={`${tdCls} text-right whitespace-nowrap`}>
                      {p.precio !== null ? (
                        <span className="font-semibold text-navy tabular-nums">{pesos(p.precio)}</span>
                      ) : sug ? (
                        <span className="text-acero tabular-nums" title="Sugerido por el tarifario">
                          ~{pesos(sug.precio)}
                          <span className="block text-[11px]">sugerido {sug.precioConIva ? "c/IVA" : "+IVA"}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-acero">sin tarifa</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableShell>
      )}
    </PageContainer>
  );
}
