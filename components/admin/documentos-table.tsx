"use client";

import { useMemo } from "react";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { FolderOpen } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Pill } from "@/components/ui/pill";
import { TableShell, rowCls, tableCls, tbodyCls, thCls, theadRowCls } from "@/components/ui/table-shell";
import { ESTADO_VTO_COLOR, ESTADO_VTO_LABEL, estadoVencimiento, fechaCorta, labelTipo, textoDias } from "@/lib/vencimientos";

const TIPO_COLOR: Record<string, string> = {
  seguro_vehiculo: "bg-blue-100 text-blue-800",
  recibo_sueldo: "bg-purple-100 text-purple-800",
  gasto_combustible: "bg-orange-100 text-orange-800",
  comprobante_pago: "bg-green-100 text-green-800",
  otro: "bg-gray-100 text-gray-700",
};

type Documento = {
  id: string;
  nombre: string;
  tipo: string;
  fecha: string | null;
  monto: number | null;
  url: string | null;
  archivoUrl?: string | null;
  vencimiento: string | null;
  emisor?: string | null;
  numero?: string | null;
  empleado: { nombre: string; apellido: string | null } | null;
  vehiculo: { patente: string; modelo: string } | null;
};

export default function DocumentosTable({ documentos }: { documentos: Documento[] }) {
  const idsKey = documentos.map((d) => d.id).join(",");
  const listItems = useMemo(
    () => idsKey.split(",").filter(Boolean).map((id) => ({ id, href: "/admin/documentos" })),
    [idsKey]
  );
  useKeyboardList(listItems, "/admin/documentos");
  const { activeId } = useAdminKeyboardContext();

  return (
    <TableShell>
      <table className={tableCls}>
        <thead>
          <tr className={theadRowCls}>
            <th className={thCls}>Nombre</th>
            <th className={thCls}>Tipo</th>
            <th className={`${thCls} hidden sm:table-cell`}>Vinculado a</th>
            <th className={`${thCls} hidden md:table-cell`}>Fecha</th>
            <th className={thCls}>Vencimiento</th>
            <th className={`${thCls} hidden md:table-cell`}>Monto</th>
            <th className={thCls}>Archivo</th>
          </tr>
        </thead>
        <tbody className={tbodyCls}>
          {documentos.map((doc) => (
            <tr
              key={doc.id}
              className={rowCls(activeId === doc.id)}
            >
              <td className="px-4 py-3 font-medium text-navy">
                {doc.nombre}
                {(doc.emisor || doc.numero) && (
                  <span className="block text-[11px] font-normal text-acero">
                    {[doc.emisor, doc.numero && `N° ${doc.numero}`].filter(Boolean).join(" · ")}
                  </span>
                )}
              </td>
              <td className="px-4 py-3">
                <Pill className={TIPO_COLOR[doc.tipo] ?? "bg-gray-100 text-gray-700"}>{labelTipo(doc.tipo)}</Pill>
              </td>
              <td className="px-4 py-3 hidden sm:table-cell text-xs text-acero">
                {doc.empleado
                  ? `${doc.empleado.apellido ?? ""} ${doc.empleado.nombre}`
                  : doc.vehiculo
                  ? `${doc.vehiculo.patente} · ${doc.vehiculo.modelo}`
                  : "—"}
              </td>
              <td className="px-4 py-3 hidden md:table-cell text-acero">
                {doc.fecha ? new Date(doc.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" }) : "—"}
              </td>
              <td className="px-4 py-3 text-xs">
                {doc.vencimiento ? (
                  (() => {
                    const v = estadoVencimiento(doc.vencimiento, doc.tipo);
                    return (
                      <Pill title={textoDias(v.dias)} className={ESTADO_VTO_COLOR[v.estado]}>
                        {fechaCorta(doc.vencimiento)} · {ESTADO_VTO_LABEL[v.estado]}
                      </Pill>
                    );
                  })()
                ) : (
                  <span className="text-gray-400">—</span>
                )}
              </td>
              <td className="px-4 py-3 hidden md:table-cell text-acero">
                {doc.monto != null ? `$${doc.monto.toLocaleString("es-AR")}` : "—"}
              </td>
              <td className="px-4 py-3">
                {doc.archivoUrl ? (
                  <a
                    href={`/api/documentos/${doc.id}/archivo`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-[#1E3A5F] hover:underline"
                  >
                    Ver archivo
                  </a>
                ) : doc.url && /^https?:\/\//i.test(doc.url) ? (
                  <a
                    href={doc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-navy-light hover:underline"
                  >
                    Ver
                  </a>
                ) : (
                  <span className="text-xs text-gray-400">Sin archivo</span>
                )}
              </td>
            </tr>
          ))}
          {documentos.length === 0 && (
            <tr>
              <td colSpan={7}>
                <EmptyState compact icon={FolderOpen} title="No hay documentos registrados aún" description="Cargá seguros, VTV, licencias y comprobantes con “Cargar documento”." />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </TableShell>
  );
}
