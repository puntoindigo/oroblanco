"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { Check, Copy, Users } from "lucide-react";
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
  activo: boolean;
  vehiculo: { id: string; patente: string } | null;
  cbu: string | null;
  alias: string | null;
  _count: { viajes: number; documentos: number };
};

/** Alias o CBU con botón para copiarlo (para pegarlo en el home banking). */
function Copiable({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(valor).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        });
      }}
      className="mt-0.5 inline-flex max-w-full items-center gap-1 rounded text-xs text-acero hover:text-navy focus-visible:outline-2 focus-visible:outline-oro"
      title={`Copiar ${etiqueta}`}
      aria-label={`Copiar ${etiqueta} ${valor}`}
    >
      <span className="shrink-0">{etiqueta}</span>
      <span className="truncate font-mono">{valor}</span>
      {ok ? <Check className="size-3 shrink-0 text-green-600" aria-hidden /> : <Copy className="size-3 shrink-0" aria-hidden />}
      {ok && <span className="sr-only">copiado</span>}
    </button>
  );
}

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
                      {emp.alias && <Copiable etiqueta="Alias" valor={emp.alias} />}
                      {emp.cbu && <Copiable etiqueta="CBU" valor={emp.cbu} />}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 hidden sm:table-cell">
                  {emp.vehiculo ? (
                    <Link href={`/admin/vehiculos/${emp.vehiculo.id}/editar`} className="font-mono text-xs font-semibold text-navy hover:underline">
                      {emp.vehiculo.patente}
                    </Link>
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
