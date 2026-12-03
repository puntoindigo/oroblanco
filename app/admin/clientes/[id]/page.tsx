import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import Link from "next/link";
import ClienteForm from "@/components/admin/cliente-form";
import DeleteClienteButton from "./DeleteClienteButton";
import { Landmark, Phone, Plus, Receipt, Route } from "lucide-react";
import { ESTADO_VIAJE_COLORS, ESTADO_VIAJE_LABELS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import { StatCard } from "@/components/ui/stat-card";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls, tdCls } from "@/components/ui/table-shell";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

function toArgDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = new Date(d);
  const day = String(date.getUTCDate()).padStart(2, "0");
  const mon = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${mon}/${date.getUTCFullYear()}`;
}

export default async function ClienteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSession();
  const { id } = await params;
  const cliente = await prisma.cliente.findUnique({
    where: { id },
    include: {
      viajes: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          estado: true,
          fecha: true,
          origen: true,
          destino: true,
          precio: true,
          nroRemito: true,
        },
      },
      _count: { select: { viajes: true } },
    },
  });
  if (!cliente) notFound();

  const totalViajes = cliente.viajes.reduce((s, v) => s + (v.precio ?? 0), 0);

  return (
    <PageContainer>
      <PageHeader
        title={cliente.empresa?.trim() || cliente.nombre}
        description={cliente.empresa ? cliente.nombre : undefined}
        actions={
          <>
            <ActionLink href={`/admin/cuenta-corriente/${id}`} variant="secondary">
              <Landmark aria-hidden /> Cuenta corriente
            </ActionLink>
            <DeleteClienteButton id={id} viajeCount={cliente._count.viajes} />
          </>
        }
      />

      <div className="space-y-8">
        {/* Stats rápidas */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          <StatCard label="Viajes" value={cliente._count.viajes} icon={Route} />
          <StatCard
            label="Facturado"
            value={totalViajes > 0 ? `$${totalViajes.toLocaleString("es-AR", { maximumFractionDigits: 0 })}` : "—"}
            icon={Receipt}
          />
          {cliente.tel && (
            <StatCard
              label="Teléfono"
              className="col-span-2 sm:col-span-1"
              icon={Phone}
              value={
                <a href={`tel:${cliente.tel}`} className="text-lg text-navy-light hover:underline">
                  {cliente.tel}
                </a>
              }
            />
          )}
        </div>

        {/* Datos del cliente */}
        <section>
          <h2 className="mb-3 font-heading text-lg font-semibold text-navy">Datos del cliente</h2>
          <ClienteForm cliente={cliente} />
        </section>

        {/* Historial de viajes */}
        <section>
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2 className="font-heading text-lg font-semibold text-navy">
              Historial de viajes <span className="text-acero">({cliente._count.viajes})</span>
            </h2>
            <ActionLink href={`/admin/viajes/nuevo?clienteId=${id}`}>
              <Plus aria-hidden /> Nuevo viaje
            </ActionLink>
          </div>

          {cliente.viajes.length === 0 ? (
            <EmptyState icon={Route} title="Sin viajes" description="Sin viajes registrados aún." />
          ) : (
            <TableShell>
              <table className={tableCls}>
                <TableHead
                  headers={[
                    "Fecha",
                    { label: "Ruta", className: "hidden sm:table-cell" },
                    "Estado",
                    { label: "Precio", className: "text-right" },
                    "",
                  ]}
                />
                <tbody className={tbodyCls}>
                  {cliente.viajes.map((v) => (
                    <tr key={v.id} className={rowCls()}>
                      <td className={cn(tdCls, "font-mono text-xs text-navy")}>{toArgDate(v.fecha)}</td>
                      <td className={cn(tdCls, "hidden text-xs text-acero sm:table-cell")}>
                        {v.origen} → {v.destino}
                      </td>
                      <td className={tdCls}>
                        <Pill className={ESTADO_VIAJE_COLORS[v.estado]}>{ESTADO_VIAJE_LABELS[v.estado] ?? v.estado}</Pill>
                      </td>
                      <td className={cn(tdCls, "text-right font-medium tabular-nums text-navy")}>
                        {v.precio
                          ? `$${v.precio.toLocaleString("es-AR", { maximumFractionDigits: 0 })}`
                          : "—"}
                      </td>
                      <td className={cn(tdCls, "text-right")}>
                        <Link href={`/admin/viajes/${v.id}`} className="text-xs font-medium text-navy-light hover:underline">
                          Ver →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableShell>
          )}
        </section>
      </div>
    </PageContainer>
  );
}
