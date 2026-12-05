"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { CreditCard } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { actionClass } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { EmptyState, LoadingState } from "@/components/ui/empty-state";
import { TableShell, rowCls, tableCls, tbodyCls, thCls, theadRowCls } from "@/components/ui/table-shell";

type PagoFacturaItem = {
  factura: { numero: string; total: number; estado: string };
};

type Pago = {
  id: string;
  nroCheque: string | null;
  tipo: string;
  monto: number;
  fechaAcreditacion: string | null;
  emisorNombre: string | null;
  emisorCuit: string | null;
  facturas: PagoFacturaItem[];
};

function formatARS(n: number) {
  return "$" + n.toLocaleString("es-AR");
}

export default function PagosPage() {
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [factInput, setFactInput] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkMsg, setLinkMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const fetchPagos = useCallback(() => {
    fetch("/api/pagos")
      .then((r) => r.json())
      .then(setPagos)
      .finally(() => setLoading(false));
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    fetchPagos();
  }, [fetchPagos]);

  // Primera carga: `loading` ya arranca en true, así que el effect no setea estado sincrónicamente.
  useEffect(() => { fetchPagos(); }, [fetchPagos]);

  const listItems = useMemo(
    () => pagos.map((p) => ({ id: p.id, href: "/admin/pagos" })),
    [pagos]
  );
  useKeyboardList(listItems, "/admin/pagos");
  const { activeId } = useAdminKeyboardContext();

  const total = pagos.reduce((s, p) => s + p.monto, 0);
  const hoy = new Date();
  const pendientes = pagos.filter((p) => p.fechaAcreditacion && new Date(p.fechaAcreditacion) > hoy);

  function toggleAll() {
    if (selected.size === pagos.length) setSelected(new Set());
    else setSelected(new Set(pagos.map((p) => p.id)));
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function vincular() {
    const nums = factInput.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
    if (nums.length === 0) { setLinkMsg({ ok: false, text: "Ingresá al menos un número de factura" }); return; }
    if (selected.size === 0) { setLinkMsg({ ok: false, text: "Seleccioná al menos un cheque" }); return; }
    setLinking(true);
    setLinkMsg(null);
    try {
      const res = await fetch("/api/pagos/vincular", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pagoIds: Array.from(selected), facturaNumeros: nums }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const aviso = data.noEncontradas?.length
        ? ` (no encontradas: ${data.noEncontradas.join(", ")} — importar ARCA primero)`
        : "";
      setLinkMsg({ ok: true, text: `Vinculados a ${data.facturas.join(", ")}${aviso}` });
      setSelected(new Set());
      setFactInput("");
      load();
    } catch (e: unknown) {
      setLinkMsg({ ok: false, text: e instanceof Error ? e.message : "Error" });
    } finally {
      setLinking(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="Pagos / Cheques"
        description={
          <>
            {pagos.length} registros · Total{" "}
            <span className="font-semibold text-navy-light">{formatARS(total)}</span>
            {pendientes.length > 0 && (
              <> · <span className="text-amber-700">{pendientes.length} por acreditar</span></>
            )}
          </>
        }
      />

      {/* Panel vincular */}
      <Panel className="mb-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-acero mb-1">
            Vincular seleccionados a facturas (números separados por coma)
          </label>
          <input
            value={factInput}
            onChange={(e) => setFactInput(e.target.value)}
            placeholder="Números de factura"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#C9A84C] transition-colors"
          />
        </div>
        <button
          onClick={vincular}
          disabled={linking || selected.size === 0}
          className={actionClass("primary", "md")}
        >
          {linking ? "Vinculando..." : `Vincular ${selected.size > 0 ? `(${selected.size})` : ""}`}
        </button>
      </Panel>
      {linkMsg && (
        <p className={`text-sm mb-4 ${linkMsg.ok ? "text-green-700" : "text-red-600"}`}>
          {linkMsg.ok ? "✔ " : "✗ "}{linkMsg.text}
        </p>
      )}

      {/* Tabla */}
      {loading ? (
        <LoadingState />
      ) : (
        <TableShell>
            <table className={tableCls}>
              <thead>
                <tr className={theadRowCls}>
                  <th className={`${thCls} w-8`}>
                    <input
                      type="checkbox"
                      checked={selected.size === pagos.length && pagos.length > 0}
                      onChange={toggleAll}
                      className="accent-[#C9A84C]"
                    />
                  </th>
                  <th className={thCls}>Cheque</th>
                  <th className={thCls}>Emisor</th>
                  <th className={thCls}>Monto</th>
                  <th className={thCls}>Acreditación</th>
                  <th className={thCls}>Facturas</th>
                  <th className={thCls}>Estado</th>
                </tr>
              </thead>
              <tbody className={tbodyCls}>
                {pagos.map((pago) => {
                  const acreditado = pago.fechaAcreditacion ? new Date(pago.fechaAcreditacion) <= hoy : null;
                  return (
                    <tr
                      key={pago.id}
                      onClick={() => toggle(pago.id)}
                      className={rowCls(activeId === pago.id, `cursor-pointer ${activeId !== pago.id && selected.has(pago.id) ? "bg-amber-50" : ""}`)}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selected.has(pago.id)}
                          onChange={() => toggle(pago.id)}
                          onClick={(e) => e.stopPropagation()}
                          className="accent-[#C9A84C]"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-semibold text-navy-light">
                          {pago.nroCheque ?? "—"}
                        </span>
                        {pago.tipo === "cheque_cpd" && (
                          <span className="ml-2 text-[9px] font-semibold uppercase tracking-wide text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                            CPD
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-acero">
                        {pago.emisorNombre ?? pago.emisorCuit ?? "—"}
                      </td>
                      <td className="px-4 py-3 font-semibold text-navy">
                        {formatARS(pago.monto)}
                      </td>
                      <td className="px-4 py-3 text-acero">
                        {pago.fechaAcreditacion
                          ? new Date(pago.fechaAcreditacion).toLocaleDateString("es-AR", { timeZone: "UTC" })
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-acero">
                        {pago.facturas.length > 0
                          ? pago.facturas.map((pf) => `FAC ${pf.factura.numero}`).join(", ")
                          : <span className="text-gray-400 italic">Sin vincular</span>}
                      </td>
                      <td className="px-4 py-3">
                        {acreditado === null ? (
                          <span className="text-xs text-gray-400">—</span>
                        ) : acreditado ? (
                          <Pill tone="success">Acreditado</Pill>
                        ) : (
                          <Pill tone="warning">Pendiente</Pill>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {pagos.length === 0 && (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState compact icon={CreditCard} title="No hay pagos registrados aún" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
        </TableShell>
      )}
    </PageContainer>
  );
}
