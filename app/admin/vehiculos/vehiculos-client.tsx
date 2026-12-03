"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { Car, Plus } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import { EmptyState } from "@/components/ui/empty-state";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls } from "@/components/ui/table-shell";
import { Pill } from "@/components/ui/pill";
import type { EstadoSeguro } from "@/lib/documento-vehiculo";

const SEGURO_PILL: Record<EstadoSeguro["estado"], { txt: string; tone: "success" | "warning" | "danger" }> = {
  al_dia: { txt: "Al día", tone: "success" },
  por_vencer: { txt: "Por vencer", tone: "warning" },
  vencido: { txt: "Vencido", tone: "danger" },
  sin_seguro: { txt: "Sin póliza", tone: "danger" },
};

type Vehiculo = {
  id: string; patente: string; marca: string; modelo: string;
  anio: number | null; tipo: string; activo: boolean;
  motor?: string | null; chasis?: string | null; ciaSeguro?: string | null;
  seguro?: EstadoSeguro;
};

export default function VehiculosClient({ vehiculos: initial }: { vehiculos: Vehiculo[] }) {
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>(initial);

  const listItems = useMemo(
    () => vehiculos.map((v) => ({ id: v.id, href: `/admin/vehiculos/${v.id}/editar` })),
    [vehiculos]
  );
  useKeyboardList(listItems, "/admin/vehiculos");
  const { activeId } = useAdminKeyboardContext();

  async function toggleActivo(v: Vehiculo) {
    await fetch(`/api/vehiculos/${v.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activo: !v.activo }),
    });
    setVehiculos((prev) => prev.map((x) => x.id === v.id ? { ...x, activo: !v.activo } : x));
  }

  async function deleteVehiculo(id: string) {
    if (!confirm("¿Eliminar vehículo? Solo es posible si no tiene viajes o gastos asociados.")) return;
    const res = await fetch(`/api/vehiculos/${id}`, { method: "DELETE" });
    if (res.ok) setVehiculos((prev) => prev.filter((v) => v.id !== id));
    else alert("No se puede eliminar: tiene registros asociados.");
  }

  return (
    <PageContainer>
      <PageHeader
        title="Vehículos"
        description={`Flota disponible para asignar a viajes · ${vehiculos.filter((v) => v.activo).length} activos de ${vehiculos.length}`}
        actions={
          <ActionLink href="/admin/vehiculos/nuevo">
            <Plus aria-hidden /> Nuevo vehículo
          </ActionLink>
        }
      />

      {vehiculos.length === 0 ? (
        <EmptyState
          icon={Car}
          title="Sin vehículos registrados"
          description="Cargá camiones, semis y acoplados para asignarlos a los viajes."
          action={<ActionLink href="/admin/vehiculos/nuevo">Nuevo vehículo</ActionLink>}
        />
      ) : (
        <TableShell>
          <table className={tableCls}>
            <TableHead headers={["Patente", "Marca / Modelo", "Año", "Tipo", "Seguro", "Estado", ""]} />
            <tbody className={tbodyCls}>
              {vehiculos.map((v) => (
                <tr key={v.id} className={rowCls(activeId === v.id)}>
                  <td className="px-4 py-3 font-mono font-semibold text-navy">{v.patente}</td>
                  <td className="px-4 py-3 text-navy">
                    {v.marca} {v.modelo}
                    {(v.motor || v.chasis) && (
                      <span className="block text-[10px] text-acero">
                        {v.motor && `Motor: ${v.motor}`}{v.motor && v.chasis && " · "}{v.chasis && `Chasis: ${v.chasis}`}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-acero">{v.anio ?? "—"}</td>
                  <td className="px-4 py-3 text-xs text-acero">{v.tipo}</td>
                  <td className="px-4 py-3 text-xs text-acero">
                    {v.seguro ? (
                      <Pill
                        tone={SEGURO_PILL[v.seguro.estado].tone}
                        title={v.seguro.vence ? `Cubierto hasta ${new Date(v.seguro.vence).toLocaleDateString("es-AR", { timeZone: "UTC" })}` : undefined}
                      >
                        {SEGURO_PILL[v.seguro.estado].txt}
                        {v.seguro.vence && ` · ${new Date(v.seguro.vence).toLocaleDateString("es-AR", { timeZone: "UTC" })}`}
                      </Pill>
                    ) : null}
                    <span className="mt-0.5 block">{v.seguro?.compania ?? v.ciaSeguro ?? "—"}</span>
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => toggleActivo(v)}
                      className={`text-xs font-semibold px-2 py-0.5 rounded-full ${v.activo ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-500"}`}>
                      {v.activo ? "Activo" : "Inactivo"}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                    <Link href={`/admin/vehiculos/${v.id}/editar`} className="text-xs text-navy-light hover:underline">
                      Ficha y documentos
                    </Link>
                    <button onClick={() => deleteVehiculo(v.id)} className="text-xs text-red-400 hover:text-red-600">
                      Borrar
                    </button>
                    </div>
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
