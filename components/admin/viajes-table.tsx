"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ESTADO_VIAJE_LABELS, ESTADO_VIAJE_COLORS } from "@/lib/constants";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { Route } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { ActionLink } from "@/components/ui/action";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls, tdCls } from "@/components/ui/table-shell";
import { cn } from "@/lib/utils";

type Vehiculo = { patente: string; marca: string; modelo: string } | null;
type Viaje = {
  id: string;
  estado: string;
  fecha: Date | null;
  origen: string;
  destino: string;
  tipoCarga: string;
  cliente: string;
  empresa: string | null;
  clienteTel: string | null;
  precio: number | null;
  vehiculo: Vehiculo;
};

const ESTADOS_FILTER = [
  { value: "", label: "Todos" },
  { value: "PRESUPUESTO", label: "Presupuesto" },
  { value: "PENDIENTE", label: "Pendiente" },
  { value: "EN_CURSO", label: "En curso" },
  { value: "EN_TPR", label: "En TPR" },
  { value: "EIR_RECIBIDO", label: "EIR recibido" },
  { value: "FACTURADO", label: "Facturado" },
  { value: "COBRADO", label: "Cobrado" },
  { value: "CANCELADO", label: "Cancelado" },
];

const PERIODOS = [
  { value: "mes", label: "Este mes" },
  { value: "3m", label: "Últimos 3 meses" },
  { value: "todo", label: "Todo" },
];

function inicioMes(mesesAtras = 0) {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() - mesesAtras, 1);
}

export default function ViajesTable({ viajes }: { viajes: Viaje[] }) {
  const router = useRouter();
  const [filtro, setFiltro] = useState("");
  const [periodo, setPeriodo] = useState("mes");
  const [changingId, setChangingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  const desde = periodo === "mes" ? inicioMes(0) : periodo === "3m" ? inicioMes(2) : null;

  const filtered = viajes
    .filter((v) => !filtro || v.estado === filtro)
    .filter((v) => !desde || (v.fecha && new Date(v.fecha) >= desde));

  const listItems = useMemo(
    () => filtered.map((v) => ({ id: v.id, href: `/admin/viajes/${v.id}` })),
    [filtered]
  );
  useKeyboardList(listItems, "/admin/viajes/nuevo");
  const { activeId } = useAdminKeyboardContext();

  async function changeEstado(id: string, estado: string) {
    setChangingId(id);
    await fetch(`/api/viajes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado }),
    });
    router.refresh();
    setChangingId(null);
  }

  async function duplicarViaje(id: string) {
    setDuplicatingId(id);
    const res = await fetch(`/api/viajes/${id}/duplicate`, { method: "POST" });
    if (res.ok) {
      const nuevo = await res.json();
      router.push(`/admin/viajes/${nuevo.id}`);
    } else {
      alert("Error al duplicar el viaje.");
      setDuplicatingId(null);
    }
  }

  async function deleteViaje(id: string) {
    if (!confirm("¿Eliminar este viaje?")) return;
    await fetch(`/api/viajes/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {/* Filtros de período */}
      <div className="flex flex-wrap gap-1.5 items-center">
        <span className="text-xs text-acero font-medium mr-1">Período:</span>
        {PERIODOS.map((p) => (
          <button
            key={p.value}
            onClick={() => setPeriodo(p.value)}
            className={`text-xs px-3 py-1.5 rounded-full font-medium transition-colors ${
              periodo === p.value
                ? "bg-navy text-white"
                : "bg-white border border-navy/10 text-acero hover:bg-blanco"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Filtros de estado */}
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {ESTADOS_FILTER.map((e) => (
          <button
            key={e.value}
            onClick={() => setFiltro(e.value)}
            className={`shrink-0 text-xs px-3 py-1.5 rounded-full font-medium transition-colors ${
              filtro === e.value
                ? "bg-oro text-navy"
                : "bg-white border border-navy/10 text-acero hover:bg-blanco"
            }`}
          >
            {e.label}
            {e.value && (
              <span className="ml-1 text-[10px] opacity-70">
                ({viajes.filter((v) => !desde || (v.fecha && new Date(v.fecha) >= desde)).filter((v) => v.estado === e.value).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Route}
          title={filtro ? `No hay viajes en estado "${ESTADO_VIAJE_LABELS[filtro]}"` : "No hay viajes en este período"}
          description="Probá con otro período o estado, o registrá un viaje nuevo."
          action={<ActionLink href="/admin/viajes/nuevo">Registrar viaje</ActionLink>}
        />
      ) : (
        <>
        {/* Celular: tarjetas (tocar abre el viaje). */}
        <ul className="space-y-2.5 md:hidden">
          {filtered.map((v) => (
            <li key={v.id}>
              <Link
                href={`/admin/viajes/${v.id}`}
                className={cn("card-ob block p-4 active:bg-fondo", activeId === v.id && "ring-2 ring-oro")}
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-base font-bold text-navy">{v.empresa?.trim() || v.cliente}</div>
                    <div className="truncate text-[0.95rem] text-navy-light">
                      {v.origen} → {v.destino}
                    </div>
                  </div>
                  <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold", ESTADO_VIAJE_COLORS[v.estado] ?? "bg-gray-100 text-gray-700")}>
                    {ESTADO_VIAJE_LABELS[v.estado] ?? v.estado}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-3 text-sm text-acero">
                  <span>{v.fecha ? new Date(v.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" }) : "Sin fecha"}</span>
                  {v.vehiculo?.patente && <span className="font-mono">{v.vehiculo.patente}</span>}
                  {v.precio != null && (
                    <span className="ml-auto font-semibold text-navy">${Math.round(v.precio).toLocaleString("es-AR")}</span>
                  )}
                </div>
              </Link>
            </li>
          ))}
          <li className="pt-1 text-center text-xs text-acero">
            {filtered.length} viaje{filtered.length !== 1 ? "s" : ""}
          </li>
        </ul>
        <TableShell className="hidden md:block" footer={`${filtered.length} viaje${filtered.length !== 1 ? "s" : ""}`}>
            <table className={tableCls}>
              <TableHead headers={["Estado", "Fecha", "Cliente", "Ruta", "Tipo", "Precio", "Vehículo", ""]} />
              <tbody className={tbodyCls}>
                {filtered.map((v) => (
                  <tr
                    key={v.id}
                    className={rowCls(activeId === v.id)}
                  >
                    <td className={tdCls}>
                      <select
                        value={v.estado}
                        disabled={changingId === v.id}
                        onChange={(e) => changeEstado(v.id, e.target.value)}
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full border-0 cursor-pointer focus:outline-none ${
                          ESTADO_VIAJE_COLORS[v.estado] ?? "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {Object.entries(ESTADO_VIAJE_LABELS).map(([val, lbl]) => (
                          <option key={val} value={val}>{lbl}</option>
                        ))}
                      </select>
                    </td>
                    <td className={cn(tdCls, "text-xs text-acero whitespace-nowrap")}>
                      {v.fecha ? new Date(v.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" }) : "—"}
                    </td>
                    <td className={tdCls}>
                      <div className="font-medium text-navy">{v.empresa?.trim() || v.cliente}</div>
                      {v.clienteTel && <div className="text-xs text-acero">{v.clienteTel}</div>}
                    </td>
                    <td className={cn(tdCls, "whitespace-nowrap text-xs")}>
                      <span className="text-navy-light font-medium">{v.origen}</span>
                      <span className="text-acero mx-1">→</span>
                      <span className="text-navy-light font-medium">{v.destino}</span>
                    </td>
                    <td className={cn(tdCls, "text-xs text-acero")}>{v.tipoCarga}</td>
                    <td className={cn(tdCls, "whitespace-nowrap")}>
                      {v.precio != null ? (
                        <span className="text-sm font-semibold text-navy">
                          ${v.precio.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      ) : "—"}
                    </td>
                    <td className={cn(tdCls, "text-xs text-acero font-mono")}>
                      {v.vehiculo?.patente ?? "—"}
                    </td>
                    <td className={tdCls}>
                      <div className="flex items-center gap-2">
                        <Link href={`/admin/viajes/${v.id}`} className="text-xs text-navy-light hover:text-oro transition-colors">
                          Editar
                        </Link>
                        <button
                          onClick={() => duplicarViaje(v.id)}
                          disabled={duplicatingId === v.id}
                          className="text-xs text-acero hover:text-navy-light transition-colors disabled:opacity-50"
                          title="Duplicar como Pendiente"
                        >
                          {duplicatingId === v.id ? "..." : "Duplicar"}
                        </button>
                        <button onClick={() => deleteViaje(v.id)} className="text-xs text-red-400 hover:text-red-600 transition-colors">
                          Borrar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
        </TableShell>
        </>
      )}
    </div>
  );
}
