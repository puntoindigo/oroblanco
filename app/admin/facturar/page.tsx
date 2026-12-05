import Link from "next/link";
import { Receipt } from "lucide-react";
import { requireSession } from "@/lib/require-session";
import { prisma } from "@/lib/prisma";
import { viajesPorFacturar } from "@/lib/facturar";
import { agruparPorCliente, sumar } from "@/lib/facturar-calculo";
import { formatNumeroViaje } from "@/lib/viaje-numero";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { FacturarCliente, type FacturaAdjunta } from "./facturar-cliente";

export const dynamic = "force-dynamic";

/**
 * /admin/facturar — lo que hay que facturar, agrupado por cliente. Las facturas se emiten a mano (o las
 * emite la contadora): desde acá se le pide (texto para WhatsApp o planilla) y se adjunta el PDF emitido.
 */
export default async function FacturarPage({ searchParams }: { searchParams: Promise<{ todos?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const todos = sp.todos === "1";
  const [viajes, recientes] = await Promise.all([
    viajesPorFacturar(todos),
    prisma.factura.findMany({
      where: { movimiento: "emitida", origen: "manual" },
      select: {
        id: true, tipo: true, puntoVenta: true, numero: true, fecha: true, razonSocial: true, total: true, archivoUrl: true,
        _count: { select: { viajes: true } },
        viajes: { select: { viaje: { select: { numero: true } } }, orderBy: { viaje: { numero: "asc" } }, take: 6 },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);
  const grupos = agruparPorCliente(viajes);
  const tot = sumar(grupos);
  const adjuntas: FacturaAdjunta[] = recientes.map((f) => ({
    id: f.id,
    comprobante: `${f.tipo} ${f.puntoVenta}-${f.numero}`,
    fecha: f.fecha.toISOString(),
    razonSocial: f.razonSocial,
    total: f.total,
    viajes: f._count.viajes,
    numerosViajes: [
      ...f.viajes.slice(0, 5).map((x) => formatNumeroViaje(x.viaje.numero)),
      ...(f._count.viajes > 5 ? [`+${f._count.viajes - 5}`] : []),
    ],
    tieneArchivo: !!f.archivoUrl,
  }));

  return (
    <PageContainer className="max-w-3xl">
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Receipt className="size-6 text-oro" aria-hidden /> Por facturar
          </span>
        }
        description={
          viajes.length
            ? `${viajes.length} viaje${viajes.length !== 1 ? "s" : ""} · ${grupos.length} cliente${grupos.length !== 1 ? "s" : ""}`
            : "Viajes con EIR recibido que todavía no tienen factura"
        }
        actions={
          <Link
            href={todos ? "/admin/facturar" : "/admin/facturar?todos=1"}
            className="text-xs text-acero underline-offset-2 hover:text-navy hover:underline"
          >
            {todos ? "Solo con EIR recibido" : "Ver también en curso y facturados sin comprobante"}
          </Link>
        }
      />
      <FacturarCliente grupos={grupos} totales={tot} adjuntas={adjuntas} todos={todos} />
    </PageContainer>
  );
}
