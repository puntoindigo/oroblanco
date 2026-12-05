"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ESTADO_VIAJE_LABELS, ESTADO_VIAJE_COLORS } from "@/lib/constants";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { Route, Search, SlidersHorizontal } from "lucide-react";
import { Input } from "@/components/ui/input";
import { coincideBusquedaViaje, formatNumeroViaje } from "@/lib/viaje-numero";
import { EmptyState } from "@/components/ui/empty-state";
import { ActionLink } from "@/components/ui/action";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls, tdCls } from "@/components/ui/table-shell";
import { cn } from "@/lib/utils";
import { FiltroChips } from "@/components/admin/filtro-chips";

type Vehiculo = { patente: string; marca: string; modelo: string } | null;
type Viaje = {
  id: string;
  numero: number;
  estado: string;
  fecha: Date | null;
  origen: string;
  destino: string;
  tipoCarga: string;
  cliente: string;
  empresa: string | null;
  clienteTel: string | null;
  precio: number | null;
  archivadoMotivo?: string | null;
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

export default function ViajesTable({
  viajes,
  estado = "",
  periodo: periodoParam,
  archivados = false,
  cantArchivados = 0,
  verPrecios = true,
}: {
  viajes: Viaje[];
  /** ?archivados=1: la lista son los archivados (sin filtro de período ni estado). */
  archivados?: boolean;
  /** Cantidad de archivados (para el chip). */
  cantArchivados?: number;
  /** Precio de cada viaje: solo con acceso a Plata (lib/permisos.ts). */
  verPrecios?: boolean;
  /** ?estado= de la URL ("" = todos). */
  estado?: string;
  /** ?periodo= de la URL (mes | 3m | todo; por defecto mes). */
  periodo?: string;
}) {
  const router = useRouter();
  const filtro = ESTADOS_FILTER.some((e) => e.value === estado) ? estado : "";
  const periodo = PERIODOS.some((p) => p.value === periodoParam) ? periodoParam! : "mes";
  const params = { estado: filtro || undefined, periodo: periodo === "mes" ? undefined : periodo, archivados: archivados ? "1" : undefined };
  const [verFiltros, setVerFiltros] = useState(false); // en el celular los chips van plegados
  const resumenFiltros = [
    archivados ? "Archivados" : null,
    PERIODOS.find((p) => p.value === periodo)?.label,
    filtro ? ESTADO_VIAJE_LABELS[filtro] : null,
  ].filter(Boolean).join(" · ");
  const [changingId, setChangingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const buscando = q.trim() !== "";

  const enPeriodo = useMemo(() => {
    if (archivados) return viajes;
    const desde = periodo === "mes" ? inicioMes(0) : periodo === "3m" ? inicioMes(2) : null;
    return viajes.filter((v) => !desde || (v.fecha && new Date(v.fecha) >= desde));
  }, [viajes, periodo, archivados]);
  // Buscando ("V-12", "12", "Córdoba") se busca en todos los viajes, sin filtro de período ni estado.
  const filtered = useMemo(
    () =>
      buscando
        ? viajes.filter((v) => coincideBusquedaViaje(v, q))
        : enPeriodo.filter((v) => archivados || !filtro || v.estado === filtro),
    [buscando, viajes, q, enPeriodo, filtro, archivados]
  );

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
    <div className="space-y-2 sm:space-y-4">
      <div className="flex items-center gap-2">
        <label className="relative block min-w-0 flex-1 sm:max-w-sm">
          <span className="sr-only">Buscar viaje</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-acero" aria-hidden />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar número, cliente, destino"
            className="h-10 pl-8"
          />
        </label>
        {!buscando && (
          <button
            type="button"
            onClick={() => setVerFiltros((x) => !x)}
            aria-expanded={verFiltros}
            className="inline-flex h-10 max-w-[45%] shrink-0 items-center gap-1.5 rounded-lg border border-navy/10 bg-white px-3 text-xs font-semibold text-navy sm:hidden"
          >
            <SlidersHorizontal className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{resumenFiltros || "Filtros"}</span>
          </button>
        )}
      </div>
      <div className={cn("space-y-2 sm:block sm:space-y-4", verFiltros ? "block" : "hidden")}>
      {(archivados || cantArchivados > 0) && !buscando && (
        <FiltroChips
          ruta="/admin/viajes"
          params={params}
          param="archivados"
          label="Archivo"
          tone="navy"
          activo={archivados ? "1" : ""}
          chips={[
            { value: "", label: "Activos" },
            { value: "1", label: "Archivados", count: cantArchivados },
          ]}
        />
      )}
      {!buscando && !archivados && (
        <>
        {/* Filtros: período y estado como chips, guardados en la URL (?periodo=&estado=) */}
        <FiltroChips
          ruta="/admin/viajes"
          params={params}
          param="periodo"
          label="Período"
          tone="navy"
          activo={periodo === "mes" ? "" : periodo}
          chips={PERIODOS.map((p) => ({ value: p.value === "mes" ? "" : p.value, label: p.label }))}
        />
        <FiltroChips
          ruta="/admin/viajes"
          params={params}
          param="estado"
          label="Estado"
          activo={filtro}
          ocultarVacios
          chips={ESTADOS_FILTER.map((e) => ({
            value: e.value,
            label: e.label,
            count: e.value ? enPeriodo.filter((v) => v.estado === e.value).length : enPeriodo.length,
          }))}
        />
        </>
      )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Route}
          title={buscando ? `No hay viajes que coincidan con "${q.trim()}"` : archivados ? "No hay viajes archivados" : filtro ? `No hay viajes en estado "${ESTADO_VIAJE_LABELS[filtro]}"` : "No hay viajes en este período"}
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
                    {archivados && v.archivadoMotivo && <div className="truncate text-xs text-acero">{v.archivadoMotivo}</div>}
                  </div>
                  <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold", ESTADO_VIAJE_COLORS[v.estado] ?? "bg-gray-100 text-gray-700")}>
                    {ESTADO_VIAJE_LABELS[v.estado] ?? v.estado}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-3 text-sm text-acero">
                  <span className="font-mono font-semibold text-navy-light">{formatNumeroViaje(v.numero)}</span>
                  <span>{v.fecha ? new Date(v.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" }) : "Sin fecha"}</span>
                  {v.vehiculo?.patente && <span className="font-mono">{v.vehiculo.patente}</span>}
                  {verPrecios && v.precio != null && (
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
              <TableHead headers={["N°", "Estado", "Fecha", "Cliente", "Ruta", "Tipo", ...(verPrecios ? ["Precio"] : []), "Vehículo", ""]} />
              <tbody className={tbodyCls}>
                {filtered.map((v) => (
                  <tr
                    key={v.id}
                    className={rowCls(activeId === v.id)}
                  >
                    <td className={cn(tdCls, "whitespace-nowrap font-mono text-xs font-semibold text-navy-light")}>
                      <Link href={`/admin/viajes/${v.id}`} className="hover:text-oro">{formatNumeroViaje(v.numero)}</Link>
                    </td>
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
                      {archivados && v.archivadoMotivo && <div className="mt-0.5 whitespace-normal text-acero">{v.archivadoMotivo}</div>}
                    </td>
                    <td className={cn(tdCls, "text-xs text-acero")}>{v.tipoCarga}</td>
                    {verPrecios && (
                      <td className={cn(tdCls, "whitespace-nowrap")}>
                        {v.precio != null ? (
                          <span className="text-sm font-semibold text-navy">
                            ${v.precio.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        ) : "—"}
                      </td>
                    )}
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
