import Link from "next/link";
import { BookOpenCheck, Download, FileBarChart } from "lucide-react";
import { requireSession } from "@/lib/require-session";
import { mesActual, nombreMes, parseMes } from "@/lib/reportes-calculo";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { actionClass } from "@/components/ui/action";
import ReportesMes from "@/components/admin/reportes-mes";
import ReportesPanorama from "@/components/admin/reportes-panorama";

export const dynamic = "force-dynamic";

export default async function ReportesPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const mes = parseMes(sp.mes) ?? mesActual();

  const tarjetas = [
    {
      href: `/admin/reportes/iva?mes=${mes.clave}`,
      icon: BookOpenCheck,
      titulo: "Libro IVA Ventas y Compras",
      texto: "Comprobantes emitidos y recibidos del mes, débito y crédito fiscal y saldo técnico. Export CSV para el contador.",
    },
    {
      href: `/admin/reportes/resumen?mes=${mes.clave}`,
      icon: FileBarChart,
      titulo: "Resumen mensual de gestión",
      texto: "Viajes, facturado, cobrado, gastos, liquidaciones, mantenimiento, margen, deuda de clientes y top clientes. Imprimible en A4.",
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Reportes"
        description={<>Para el dueño y el contador · <span className="font-semibold text-navy">{nombreMes(mes)}</span></>}
        actions={<ReportesMes mes={mes} ruta="/admin/reportes" />}
      />
      <ReportesPanorama />
      <div className="grid gap-4 md:grid-cols-3">
        {tarjetas.map((t) => (
          <Link key={t.href} href={t.href} className="block rounded-xl border border-navy/8 bg-white p-5 transition-shadow hover:shadow-md">
            <t.icon className="size-6 text-[#9C7F2E]" aria-hidden />
            <h2 className="mt-3 font-heading text-lg font-bold text-navy">{t.titulo}</h2>
            <p className="mt-1 text-sm text-acero">{t.texto}</p>
          </Link>
        ))}
        <Panel>
          <Download className="size-6 text-[#9C7F2E]" aria-hidden />
          <h2 className="mt-3 font-heading text-lg font-bold text-navy">Export de viajes</h2>
          <p className="mt-1 text-sm text-acero">
            Viajes de {nombreMes(mes)} (por fecha del viaje) en CSV: separador «;», coma decimal, abre directo en Excel.
          </p>
          <a href={`/api/reportes/viajes?mes=${mes.clave}`} className={actionClass("primary", "sm", "mt-3")} download>
            <Download aria-hidden /> Descargar CSV
          </a>
        </Panel>
      </div>
    </PageContainer>
  );
}
