"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { clienteLabel } from "@/lib/utils";
import { Contact } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { ActionLink } from "@/components/ui/action";
import { TableShell, rowCls, tableCls, tbodyCls, thCls, theadRowCls } from "@/components/ui/table-shell";

type Cliente = {
  id: string;
  nombre: string;
  empresa: string | null;
  tel: string | null;
  _count: { viajes: number };
  viajes: { precio: number | null }[];
};

export default function ClientesTable({ clientes }: { clientes: Cliente[] }) {
  const listItems = useMemo(
    () => clientes.map((c) => ({ id: c.id, href: `/admin/clientes/${c.id}` })),
    [clientes]
  );
  useKeyboardList(listItems, "/admin/clientes/nuevo");
  const { activeId } = useAdminKeyboardContext();

  if (clientes.length === 0) {
    return (
      <EmptyState
        icon={Contact}
        title="Sin clientes todavía"
        description="Los clientes se crean desde el formulario de un viaje, o manualmente."
        action={<ActionLink href="/admin/clientes/nuevo">Nuevo cliente</ActionLink>}
      />
    );
  }

  return (
    <TableShell>
      <table className={tableCls}>
        <thead>
          <tr className={theadRowCls}>
            <th className={thCls}>Cliente</th>
            <th className={`${thCls} hidden sm:table-cell`}>Teléfono</th>
            <th className={`${thCls} text-right`}>Viajes</th>
            <th className={`${thCls} text-right hidden md:table-cell`}>Facturado</th>
            <th className={thCls} />
          </tr>
        </thead>
        <tbody className={tbodyCls}>
          {clientes.map((c) => {
            const total = c.viajes.reduce((s, v) => s + (v.precio ?? 0), 0);
            return (
              <tr
                key={c.id}
                className={rowCls(activeId === c.id)}
              >
                <td className="px-4 py-3">
                  <Link href={`/admin/clientes/${c.id}`} className="font-medium text-navy hover:text-navy-light">
                    {clienteLabel(c)}
                  </Link>
                </td>
                <td className="px-4 py-3 text-acero hidden sm:table-cell">{c.tel ?? "—"}</td>
                <td className="px-4 py-3 text-right font-medium text-navy">{c._count.viajes}</td>
                <td className="px-4 py-3 text-right text-acero hidden md:table-cell">
                  {total > 0
                    ? `$${total.toLocaleString("es-AR", { maximumFractionDigits: 0 })}`
                    : "—"}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/admin/clientes/${c.id}`} className="text-xs text-navy-light hover:underline">
                    Ver →
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableShell>
  );
}
