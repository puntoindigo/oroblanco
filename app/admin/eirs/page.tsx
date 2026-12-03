import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MOVIMIENTO_EIR_LABELS } from "@/lib/constants";
import { fechaAR } from "@/lib/imagen-cliente";
import { PackageCheck, Plus, Search } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink, actionClass } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls } from "@/components/ui/table-shell";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function EirsPage({
  searchParams,
}: {
  searchParams: Promise<{ revisado?: string; q?: string }>;
}) {
  await requireSession();
  const sp = await searchParams;
  const soloSinRevisar = sp.revisado === "false";
  const q = (sp.q ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);

  const where: Prisma.EIRWhereInput = {
    ...(soloSinRevisar && { revisado: false }),
    ...(q && {
      OR: [
        { contenedorNum: { contains: q } },
        { numeroEIR: { contains: q } },
        { booking: { contains: q } },
      ],
    }),
  };

  const [eirs, sinRevisar] = await Promise.all([
    prisma.eIR.findMany({
      where,
      include: {
        viaje: { select: { id: true, origen: true, destino: true } },
        vehiculo: { select: { id: true, patente: true } },
        empleado: { select: { id: true, nombre: true, apellido: true } },
      },
      orderBy: { fecha: "desc" },
      take: 500,
    }),
    prisma.eIR.count({ where: { revisado: false } }),
  ]);

  const filtroCls = (activo: boolean) =>
    `text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${
      activo ? "bg-navy text-white border-navy" : "bg-white text-acero border-navy/10 hover:bg-blanco"
    }`;

  return (
    <PageContainer>
      <PageHeader
        title="EIRs"
        actions={
          <ActionLink href="/admin/eirs/nuevo">
            <Plus aria-hidden /> Cargar EIR
          </ActionLink>
        }
        description={
          <>
            {eirs.length} registros
            {sinRevisar > 0 && (
              <>
                {" · "}
                <Link href="/admin/eirs?revisado=false" className="font-semibold text-amber-700 hover:underline">
                  {sinRevisar} sin revisar
                </Link>
              </>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={q ? `/admin/eirs?q=${q}` : "/admin/eirs"} className={filtroCls(!soloSinRevisar)}>Todos</Link>
        <Link
          href={`/admin/eirs?revisado=false${q ? `&q=${q}` : ""}`}
          className={filtroCls(soloSinRevisar)}
        >
          Sin revisar
        </Link>
        <form method="get" className="flex w-full gap-2 sm:ml-auto sm:w-auto">
          {soloSinRevisar && <input type="hidden" name="revisado" value="false" />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Contenedor, nro o booking"
            className="min-w-0 flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-[#C9A84C] text-navy placeholder:text-gray-400"
          />
          <button className={actionClass("secondary")}>
            <Search aria-hidden /> Buscar
          </button>
        </form>
      </div>

      {eirs.length === 0 ? (
        <EmptyState
          icon={PackageCheck}
          title={`No hay EIRs${q || soloSinRevisar ? " con ese filtro" : " cargados todavía"}`}
          description="Los EIR que cargan los choferes desde la app o el admin aparecen acá."
          action={<ActionLink href="/admin/eirs/nuevo">Cargar EIR</ActionLink>}
        />
      ) : (
        <TableShell>
          <table className={tableCls}>
            <TableHead headers={["Fecha", "Nro.", "Movimiento", "Contenedor", "Armador / Buque", "Camión / Chofer", "Viaje", "Origen"]} />
            <tbody className={tbodyCls}>
              {eirs.map((e) => (
                <tr key={e.id} className={rowCls(false)}>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Link href={`/admin/eirs/${e.id}`} className="text-navy-light hover:underline">
                      {fechaAR(e.fecha)}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-navy">{e.numeroEIR ?? "—"}</td>
                  <td className="px-4 py-3 text-acero">{MOVIMIENTO_EIR_LABELS[e.movimiento] ?? e.movimiento}</td>
                  <td className="px-4 py-3 font-mono text-xs text-navy">
                    <Link href={`/admin/eirs/${e.id}`} className="hover:underline">{e.contenedorNum ?? "—"}</Link>
                    {e.tipoContenedor && <span className="ml-1 text-acero">{e.tipoContenedor}</span>}
                  </td>
                  <td className="px-4 py-3 text-acero">
                    {[e.armador, e.buque].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap">
                    {e.vehiculo ? (
                      <span className="font-mono text-navy">{e.vehiculo.patente}</span>
                    ) : (
                      <span className="text-gray-400 font-mono">{e.camionPatente ?? "—"}</span>
                    )}
                    <br />
                    {e.empleado ? (
                      <span className="text-navy">{[e.empleado.apellido, e.empleado.nombre].filter(Boolean).join(", ")}</span>
                    ) : (
                      <span className="text-gray-400">{e.choferNombre ?? "—"}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {e.viaje ? (
                      <Link href={`/admin/viajes/${e.viaje.id}`} className="text-navy-light hover:underline">
                        {e.viaje.origen} → {e.viaje.destino}
                      </Link>
                    ) : (
                      <span className="text-gray-400">Sin viaje</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="text-xs text-acero">{e.origen === "chofer" ? "Chofer" : "Admin"}</span>
                    {!e.revisado && (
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
