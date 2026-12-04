"use client";

import { hrefVehiculo } from "@/lib/vehiculo-url";
import { useMemo } from "react";
import Link from "next/link";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { Users } from "lucide-react";
import { Copiable } from "@/components/ui/copiable";
import { EmptyState } from "@/components/ui/empty-state";
import { Pill } from "@/components/ui/pill";
import { TableShell, rowCls, tableCls, tbodyCls, thCls, theadRowCls } from "@/components/ui/table-shell";

function empSlug(emp: { id: string; cuit: string | null; apellido: string | null; nombre: string }): string {
  if (emp.cuit?.trim()) return emp.cuit.replace(/\D/g, "");
  const parts = [emp.apellido, emp.nombre].filter(Boolean).join(" ");
  if (parts) {
    return parts
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }
  return emp.id;
}

type Empleado = {
  id: string;
  legajo: string | null;
  nombre: string;
  apellido: string | null;
  cuit: string | null;
  categoria: string | null;
  fechaIngreso: string | null;
  fechaBaja?: string | null;
  activo: boolean;
  vehiculo: { id: string; patente: string } | null;
  acoplado?: { id: string; patente: string } | null;
  cbu: string | null;
  alias: string | null;
  _count: { viajes: number; documentos: number };
};

export default function EmpleadosTable({ empleados }: { empleados: Empleado[] }) {
  const listItems = useMemo(
    () => empleados.map((e) => ({ id: e.id, href: "/admin/empleados" })),
    [empleados]
  );
  useKeyboardList(listItems, "/admin/empleados");
  const { activeId } = useAdminKeyboardContext();

  return (
    <>
      <TableShell>
        <table className={tableCls}>
          <thead>
            <tr className={theadRowCls}>
              <th className={thCls}>Nombre</th>
              <th className={`${thCls} hidden sm:table-cell`}>Vehículo</th>
              <th className={`${thCls} hidden sm:table-cell`}>Categoría</th>
              <th className={`${thCls} hidden md:table-cell`}>Ingreso</th>
              <th className={thCls}>Estado</th>
              <th className={thCls} />
            </tr>
          </thead>
          <tbody className={tbodyCls}>
            {empleados.map((emp) => (
              <tr
                key={emp.id}
                className={rowCls(activeId === emp.id)}
              >
                <td className="px-4 py-3">
                  <span className="font-semibold text-navy">
                    {emp.apellido ? `${emp.apellido}, ${emp.nombre}` : emp.nombre}
                  </span>
                  {emp.cuit && (
                    <span className="block text-xs text-acero">CUIL {emp.cuit}</span>
                  )}
                  {(emp.alias || emp.cbu) && (
                    <span className="flex flex-col items-start">
                      {emp.alias && <Copiable etiqueta="Alias" valor={emp.alias} className="mt-0.5 text-xs text-acero" />}
                      {emp.cbu && <Copiable etiqueta="CBU" valor={emp.cbu} className="mt-0.5 text-xs text-acero" />}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 hidden sm:table-cell">
                  {emp.vehiculo || emp.acoplado ? (
                    [emp.vehiculo, emp.acoplado].filter((x) => !!x).map((x) => (
                      <Link key={x.id} href={hrefVehiculo(x.patente)} className="block font-mono text-xs font-semibold text-navy hover:underline">
                        {x.patente}
                      </Link>
                    ))
                  ) : (
                    <span className="text-acero">—</span>
                  )}
                </td>
                <td className="px-4 py-3 hidden sm:table-cell text-acero">
                  {emp.categoria ?? "—"}
                </td>
                <td className="px-4 py-3 hidden md:table-cell text-acero">
                  {emp.fechaIngreso
                    ? new Date(emp.fechaIngreso).toLocaleDateString("es-AR", { timeZone: "UTC" })
                    : "—"}
                </td>
                <td className="px-4 py-3">
                  <Pill tone={emp.activo ? "success" : "neutral"}>{emp.activo ? "Activo" : "Inactivo"}</Pill>
                  {emp.fechaBaja && (
                    <span className="mt-0.5 block text-xs text-acero">
                      Baja {new Date(emp.fechaBaja).toLocaleDateString("es-AR", { timeZone: "UTC" })}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/admin/empleados/${empSlug(emp)}/editar`}
                    className="text-xs text-navy-light hover:underline"
                  >
                    Editar
                  </Link>
                </td>
              </tr>
            ))}
            {empleados.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <EmptyState compact icon={Users} title="No hay empleados registrados aún" description="Cargá el primero con “Nuevo empleado”." />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableShell>
    </>
  );
}
