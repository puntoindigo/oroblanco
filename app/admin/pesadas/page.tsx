import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fechaAR } from "@/lib/imagen-cliente";
import { Plus, Scale, Search } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink, actionClass } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls } from "@/components/ui/table-shell";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

const kg = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("es-AR")} kg`);

export default async function PesadasPage({
  searchParams,
}: {
  searchParams: Promise<{ revisado?: string; q?: string }>;
}) {
  await requireSession();
  const sp = await searchParams;
  const soloSinRevisar = sp.revisado === "false";
  const q = (sp.q ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);

  const where: Prisma.TicketPesadaWhereInput = {
    ...(soloSinRevisar && { revisado: false }),
    ...(q && {
      OR: [{ contenedorNum: { contains: q } }, { numeroTicket: { contains: q } }, { camionPatente: { contains: q } }],
    }),
  };

  const [pesadas, sinRevisar] = await Promise.all([
    prisma.ticketPesada.findMany({
      where,
      include: {
        viaje: { select: { id: true, origen: true, destino: true } },
        vehiculo: { select: { patente: true } },
      },
      orderBy: { fecha: "desc" },
      take: 500,
    }),
    prisma.ticketPesada.count({ where: { revisado: false } }),
  ]);

  const filtroCls = (activo: boolean) =>
    `text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${
      activo ? "bg-navy text-white border-navy" : "bg-white text-acero border-navy/10 hover:bg-blanco"
    }`;

  return (
    <PageContainer>
      <PageHeader
        title="Tickets de pesada"
        actions={
          <ActionLink href="/admin/pesadas/nuevo">
            <Plus aria-hidden /> Cargar tickets
          </ActionLink>
        }
        description={
          <>
            {pesadas.length} registros
            {sinRevisar > 0 && (
              <>
                {" · "}
                <Link href="/admin/pesadas?revisado=false" className="font-semibold text-amber-700 hover:underline">
                  {sinRevisar} sin revisar
                </Link>
              </>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={q ? `/admin/pesadas?q=${q}` : "/admin/pesadas"} className={filtroCls(!soloSinRevisar)}>Todos</Link>
        <Link href={`/admin/pesadas?revisado=false${q ? `&q=${q}` : ""}`} className={filtroCls(soloSinRevisar)}>
          Sin revisar
        </Link>
        <form method="get" className="flex w-full gap-2 sm:ml-auto sm:w-auto">
          {soloSinRevisar && <input type="hidden" name="revisado" value="false" />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Contenedor, nro o patente"
            className="min-w-0 flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-[#C9A84C] text-navy placeholder:text-gray-400"
          />
          <button className={actionClass("secondary")}>
            <Search aria-hidden /> Buscar
          </button>
        </form>
      </div>

      {pesadas.length === 0 ? (
        <EmptyState
          icon={Scale}
          title={`No hay tickets${q || soloSinRevisar ? " con ese filtro" : " cargados todavía"}`}
          description="Los tickets de balanza que cargan los choferes o el admin aparecen acá."
          action={<ActionLink href="/admin/pesadas/nuevo">Cargar tickets</ActionLink>}
        />
      ) : (
        <TableShell>
          <table className={tableCls}>
            <TableHead
              headers={[
                "Fecha", "Nro.",
                { label: "Bruto", className: "text-right" },
                { label: "Tara", className: "text-right" },
                { label: "Neto", className: "text-right" },
                "Contenedor", "Camión", "Viaje", "Origen",
              ]}
            />
            <tbody className={tbodyCls}>
              {pesadas.map((p) => (
                <tr key={p.id} className={rowCls(false)}>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Link href={`/admin/pesadas/${p.id}`} className="text-navy-light hover:underline">
                      {fechaAR(p.fecha)}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-navy">{p.numeroTicket ?? "—"}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">{kg(p.pesoBruto)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap text-acero">{kg(p.tara)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap font-semibold text-navy">{kg(p.pesoNeto)}</td>
                  <td className="px-4 py-3 font-mono text-xs">{p.contenedorNum ?? "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {p.vehiculo ? p.vehiculo.patente : <span className="text-gray-400">{p.camionPatente ?? "—"}</span>}
                  </td>
                  <td className="px-4 py-3">
                    {p.viaje ? (
                      <Link href={`/admin/viajes/${p.viaje.id}`} className="text-navy-light hover:underline">
                        {p.viaje.origen} → {p.viaje.destino}
                      </Link>
                    ) : (
                      <span className="text-gray-400">Sin viaje</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="text-xs text-acero">{p.origen === "chofer" ? "Chofer" : "Admin"}</span>
                    {!p.revisado && (
                      <Pill tone="warning" className="ml-2">Sin revisar</Pill>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      )}
    </PageContainer>
  );
}
