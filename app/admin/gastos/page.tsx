"use client";

import { useState, useEffect, useMemo } from "react";
import { TIPOS_GASTO } from "@/lib/constants";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import Link from "next/link";
import { Lock, Wallet } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { actionClass } from "@/components/ui/action";
import { EmptyState, LoadingState } from "@/components/ui/empty-state";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls } from "@/components/ui/table-shell";
import { Pill } from "@/components/ui/pill";
import GastoTicket from "@/components/admin/gasto-ticket";
import { etiquetaVinculoGasto, motivoBloqueoGasto, type VinculosGasto } from "@/lib/gastos";

type Gasto = VinculosGasto & {
  id: string; fecha: string; descripcion: string; monto: number; tipo: string;
  nroComprobante: string | null;
  comprobanteUrl?: string | null;
  vehiculo: { patente: string } | null;
  viaje: { origen: string; destino: string; cliente: string } | null;
  empleado: { id: string; nombre: string; apellido: string | null } | null;
};

type Vehiculo = { id: string; patente: string; marca: string; modelo: string };
type Empleado = { id: string; nombre: string; apellido: string | null; activo: boolean };

const nombreEmp = (e: { nombre: string; apellido: string | null }) => [e.nombre, e.apellido].filter(Boolean).join(" ");

export default function GastosPage() {
  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [empleados, setEmpleados] = useState<Empleado[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  // Hoy en DD/MM/AAAA
  const hoyDdMm = (() => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  })();
  const [form, setForm] = useState({
    fecha: hoyDdMm,
    descripcion: "", monto: "", tipo: "OTRO",
    nroComprobante: "", vehiculoId: "", empleadoId: "",
  });

  useEffect(() => {
    Promise.all([
      fetch("/api/gastos").then((r) => r.json()),
      fetch("/api/vehiculos").then((r) => r.json()),
      fetch("/api/empleados").then((r) => r.json()),
    ]).then(([g, v, e]) => {
      setGastos(g);
      setVehiculos(v);
      setEmpleados(Array.isArray(e) ? e.filter((x: Empleado) => x.activo) : []);
    }).finally(() => setLoading(false));
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);
    setError("");
    try {
      // Convertir DD/MM/AAAA → YYYY-MM-DD para la API
      const [d, mo, y] = form.fecha.split("/");
      const fechaIso = y && mo && d ? `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}` : form.fecha;
      const res = await fetch("/api/gastos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, fecha: fechaIso }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setGastos((prev) => [data, ...prev]);
      setForm({ fecha: hoyDdMm, descripcion: "", monto: "", tipo: "OTRO", nroComprobante: "", vehiculoId: "", empleadoId: "" });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setAdding(false);
    }
  }

  async function deleteGasto(id: string) {
    if (!confirm("¿Eliminar este gasto?")) return;
    const res = await fetch(`/api/gastos/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "No se pudo borrar el gasto");
      return;
    }
    setGastos((prev) => prev.filter((g) => g.id !== id));
  }

  const listItems = useMemo(
    () => gastos.map((g) => ({ id: g.id, href: motivoBloqueoGasto(g) ? "/admin/gastos" : `/admin/gastos/${g.id}/editar` })),
    [gastos]
  );
  useKeyboardList(listItems, "/admin/gastos");
  const { activeId } = useAdminKeyboardContext();

  const totalMes = gastos
    .filter((g) => {
      const d = new Date(g.fecha);
      const hoy = new Date();
      return d.getUTCMonth() === hoy.getUTCMonth() && d.getUTCFullYear() === hoy.getUTCFullYear();
    })
    .reduce((s, g) => s + g.monto, 0);

  return (
    <PageContainer>
      <PageHeader
        title="Gastos"
        description={
          <>
            {gastos.length} registros · Este mes:{" "}
            <span className="font-semibold text-navy-light">${totalMes.toLocaleString("es-AR")}</span>
          </>
        }
      />

      <GastoTicket vehiculos={vehiculos} onGuardado={(g) => setGastos((prev) => [g as Gasto, ...prev])} />

      {/* Formulario */}
      <Panel className="mb-6">
      <form onSubmit={handleAdd}>
        <PanelHeader title="Cargar a mano" />
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={form.fecha}
            onChange={(e) => setForm({ ...form, fecha: e.target.value })}
            required
            placeholder="DD/MM/AAAA"
            maxLength={10}
            className={iCls}
          />
          <input value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
            required placeholder="Descripción" className={iCls} />
          <input type="number" value={form.monto} onChange={(e) => setForm({ ...form, monto: e.target.value })}
            required placeholder="Monto (ARS)" className={iCls} />
          <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} className={iCls}>
            {Object.entries(TIPOS_GASTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <input value={form.nroComprobante} onChange={(e) => setForm({ ...form, nroComprobante: e.target.value })}
            placeholder="Nro. comprobante (opcional)" className={iCls} />
          <select value={form.vehiculoId} onChange={(e) => setForm({ ...form, vehiculoId: e.target.value })} className={iCls}>
            <option value="">— Sin vehículo —</option>
            {vehiculos.map((v) => <option key={v.id} value={v.id}>{v.patente} · {v.marca} {v.modelo}</option>)}
          </select>
          <select
            value={form.empleadoId}
            onChange={(e) => setForm({ ...form, empleadoId: e.target.value })}
            aria-label="Empleado (adelanto/viático)"
            title="Si es un adelanto o viático, se sugiere descontarlo en la liquidación del empleado"
            className={iCls}
          >
            <option value="">— Empleado (adelanto/viático) —</option>
            {empleados.map((e) => <option key={e.id} value={e.id}>{nombreEmp(e)}</option>)}
          </select>
        </div>
        {error && <p className="text-red-500 text-xs mt-2">{error}</p>}
        <button type="submit" disabled={adding} className={actionClass("primary", "md", "mt-3 w-full sm:w-auto")}>
          {adding ? "Guardando..." : "Registrar"}
        </button>
      </form>
      </Panel>

      {/* Tabla */}
      {loading ? (
        <LoadingState />
      ) : gastos.length === 0 ? (
        <EmptyState icon={Wallet} title="Sin gastos registrados" description="Usá el formulario de arriba para cargar combustible, peajes, reparaciones y otros gastos." />
      ) : (
        <TableShell>
            <table className={tableCls}>
              <TableHead headers={["Fecha", "Descripción", "Tipo", "Monto", "Vehículo", "Empleado", "Comprobante", "Vínculo", ""]} />
              <tbody className={tbodyCls}>
                {gastos.map((g) => (
                  <tr key={g.id} className={rowCls(activeId === g.id)}>
                    <td className="px-4 py-3 text-xs text-acero whitespace-nowrap">
                      {new Date(g.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" })}
                    </td>
                    <td className="px-4 py-3 text-navy">{g.descripcion}</td>
                    <td className="px-4 py-3 text-xs text-acero">{TIPOS_GASTO[g.tipo] ?? g.tipo}</td>
                    <td className="px-4 py-3 font-semibold text-navy whitespace-nowrap">
                      ${g.monto.toLocaleString("es-AR")}
                    </td>
                    <td className="px-4 py-3 text-xs text-acero font-mono">{g.vehiculo?.patente ?? "—"}</td>
                    <td className="px-4 py-3 text-xs text-acero">{g.empleado ? nombreEmp(g.empleado) : "—"}</td>
                    <td className="px-4 py-3 text-xs text-acero whitespace-nowrap">
                      {g.nroComprobante ?? (g.comprobanteUrl ? "" : "—")}
                      {g.comprobanteUrl && (
                        <a href={`/api/gastos/${g.id}/comprobante`} target="_blank" rel="noopener noreferrer"
                          className={`${g.nroComprobante ? "ml-2 " : ""}font-medium text-navy-light hover:text-oro`}>
                          Ver ticket
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {etiquetaVinculoGasto(g) ? (
                        <Pill tone="info" title={motivoBloqueoGasto(g) ?? undefined}>{etiquetaVinculoGasto(g)}</Pill>
                      ) : g.empleado ? (
                        <Pill tone="warning">Adelanto pendiente</Pill>
                      ) : (
                        <span className="text-xs text-acero">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {motivoBloqueoGasto(g) ? (
                        <span
                          className="inline-flex items-center gap-1 text-xs text-gray-400 cursor-help whitespace-nowrap"
                          title={`No se puede editar ni borrar: ${motivoBloqueoGasto(g)}`}
                          aria-label={`Bloqueado: ${motivoBloqueoGasto(g)}`}
                        >
                          <Lock className="size-3.5" aria-hidden /> Bloqueado
                        </span>
                      ) : (
                        <div className="flex items-center gap-3 whitespace-nowrap">
                          <Link
                            href={`/admin/gastos/${g.id}/editar`}
                            className="text-xs font-medium text-navy-light hover:text-oro"
                            title="Editar gasto"
                          >
                            Editar
                          </Link>
                          <button
                            onClick={() => deleteGasto(g.id)}
                            title="Borrar gasto"
                            className="text-xs text-red-400 hover:text-red-600"
                          >
                            Borrar
                          </button>
                        </div>
                      )}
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

const iCls = "border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#C9A84C] transition-colors text-navy placeholder:text-gray-400 w-full";
