import { Wrench } from "lucide-react";
import { flotaConMantenimiento } from "@/lib/mantenimiento";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { ActionLink } from "@/components/ui/action";
import MantenimientoClient, { type VehiculoFlota } from "./mantenimiento-client";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export default async function MantenimientoPage() {
  await requireSession();
  const flota = await flotaConMantenimiento();

  const datos: VehiculoFlota[] = flota.map((v) => ({
    id: v.id,
    patente: v.patente,
    marca: v.marca,
    modelo: v.modelo,
    kmActual: v.kmActual,
    estado: v.estado,
    mantenimientos: v.mantenimientos.map((m) => ({ ...m, fecha: m.fecha.toISOString(), proximaFecha: iso(m.proximaFecha) })),
    pendientes: v.pendientes.map((p) => ({
      id: p.id,
      tipo: p.tipo,
      proximoKm: p.proximoKm,
      proximaFecha: iso(p.proximaFecha),
      estado: p.estado,
      dias: p.dias,
      kmRestantes: p.kmRestantes,
    })),
  }));

  const vencidos = datos.filter((v) => v.estado === "vencido").length;
  const proximos = datos.filter((v) => v.estado === "proximo").length;
  // El costo total del año es un monto agregado: se ve en Plata (gastos/reportes), no acá (lib/permisos.ts).

  return (
    <PageContainer>
      <PageHeader
        title="Mantenimiento de flota"
        description="Historial por camión y próximo service por km o fecha. Alerta a 15 días o 1.000 km."
      />
      {datos.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="No hay camiones activos"
          description="Cargá la flota para registrar services y reparaciones."
          action={<ActionLink href="/admin/vehiculos/nuevo">Agregar camión</ActionLink>}
        />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <StatCard label="Con service vencido" value={vencidos} tone={vencidos ? "negative" : "default"} icon={Wrench} />
            <StatCard label="Service próximo" value={proximos} hint="≤ 15 días o ≤ 1.000 km" />
          </div>
          <MantenimientoClient flota={datos} />
        </>
      )}
    </PageContainer>
  );
}
