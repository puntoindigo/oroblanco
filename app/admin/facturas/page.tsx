"use client";

import { use, useState, useEffect, useRef, useMemo } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { Download, Receipt } from "lucide-react";
import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { actionClass } from "@/components/ui/action";
import { EmptyState, LoadingState } from "@/components/ui/empty-state";
import { FiltroChips, hrefCon } from "@/components/admin/filtro-chips";
import { AccionPrincipal } from "@/components/admin/accion-principal";
import { TableHead, TableShell, rowCls, tableCls, tbodyCls } from "@/components/ui/table-shell";

type Factura = {
  id: string; movimiento: string; tipo: string; puntoVenta: string; numero: string;
  fecha: string; cuit: string; razonSocial: string; nombreCliente?: string | null; montoNeto: number; iva: number; total: number;
  viajeId: string | null;
  estado?: string;
  cae?: string | null;
  arcaAmbiente?: string | null;
  viaje: { id: string; origen: string; destino: string; cliente: string } | null;
};

type ViajeOpt = { id: string; label: string };

const MOVIMIENTOS = [
  { value: "", label: "Emitidas" },
  { value: "recibida", label: "Recibidas" },
];

/** Estado de una factura para los chips. Las recibidas no se cobran: solo "con/sin viaje". */
const ESTADOS: { value: string; label: string; test: (f: Factura) => boolean; soloEmitidas?: boolean }[] = [
  { value: "", label: "Todas", test: () => true },
  { value: "pendiente", label: "Sin cobrar", test: (f) => f.estado !== "cobrada", soloEmitidas: true },
  { value: "cobrada", label: "Cobradas", test: (f) => f.estado === "cobrada", soloEmitidas: true },
  { value: "sin-viaje", label: "Sin viaje", test: (f) => !f.viajeId },
];

function mesActualLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function FacturasPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; mov?: string; estado?: string }>;
}) {
  // Filtros en la URL: ?mes=YYYY-MM&mov=recibida&estado=pendiente|cobrada|sin-viaje (vacío = default).
  const sp = use(searchParams);
  const router = useRouter();
  const pathname = usePathname();
  const mes = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? sp.mes! : mesActualLocal();
  const movimiento = sp.mov === "recibida" ? "recibida" : "emitida";
  const estados = ESTADOS.filter((e) => !e.soloEmitidas || movimiento === "emitida");
  const estadoValue = estados.some((e) => e.value === sp.estado) ? (sp.estado ?? "") : "";
  const params = { mes: sp.mes, mov: sp.mov, estado: sp.estado };
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [viajes, setViajes] = useState<ViajeOpt[]>([]);
  // "Cargando" = el filtro actual todavía no tiene su respuesta (sin setState síncrono en el effect).
  const [cargadoKey, setCargadoKey] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState("");
  const [showImport, setShowImport] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Cargar viajes una sola vez (opciones para el selector)
  useEffect(() => {
    fetch("/api/viajes")
      .then((r) => r.json())
      .then((data: Array<{ id: string; cliente: string; empresa: string | null; origen: string; destino: string; fecha: string | null }>) =>
        setViajes(
          data.map((v) => ({
            id: v.id,
            label: `${v.empresa?.trim() || v.cliente} · ${v.origen} → ${v.destino}${v.fecha ? " · " + new Date(v.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" }) : ""}`,
          }))
        )
      )
      .catch(() => {});
  }, []);

  const filtroKey = `${movimiento}|${mes}`;
  const loading = cargadoKey !== filtroKey;
  useEffect(() => {
    const params = new URLSearchParams({ movimiento });
    if (mes) params.set("mes", mes);
    fetch(`/api/facturas?${params}`)
      .then((r) => r.json())
      .then(setFacturas)
      .finally(() => setCargadoKey(`${movimiento}|${mes}`));
  }, [mes, movimiento]);

  async function handleImport() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportMsg("");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("movimiento", movimiento);
    try {
      const res = await fetch("/api/facturas/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Error al importar");
      const omitMsg = data.omitidos ? ` · ${data.omitidos} ya existían` : "";
      const errMsg = data.errores?.length ? ` · ${data.errores.length} errores` : "";
      setImportMsg(`✅ ${data.importados} importados${omitMsg}${errMsg}`);
      const params2 = new URLSearchParams({ movimiento });
      if (mes) params2.set("mes", mes);
      fetch(`/api/facturas?${params2}`).then((r) => r.json()).then(setFacturas);
      if (fileRef.current) fileRef.current.value = "";
    } catch (e: unknown) {
      setImportMsg(`❌ ${e instanceof Error ? e.message : "Error al importar"}`);
    } finally {
      setImporting(false);
    }
  }

  async function linkViaje(facturaId: string, viajeId: string) {
    const res = await fetch(`/api/facturas/${facturaId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ viajeId: viajeId || null }),
    });
    if (!res.ok) return;
    const linked = viajes.find((v) => v.id === viajeId) ?? null;
    setFacturas((prev) =>
      prev.map((f) =>
        f.id === facturaId
          ? {
              ...f,
              viajeId: viajeId || null,
              viaje: linked
                ? {
                    id: linked.id,
                    // Extraer origen/destino/cliente del label
                    cliente: linked.label.split(" · ")[0],
                    origen: linked.label.split(" · ")[1]?.split(" → ")[0] ?? "",
                    destino: linked.label.split(" · ")[1]?.split(" → ")[1]?.split(" · ")[0] ?? "",
                  }
                : null,
            }
          : f
      )
    );
  }

  async function deleteFactura(id: string) {
    if (!confirm("¿Eliminar este comprobante?")) return;
    await fetch(`/api/facturas/${id}`, { method: "DELETE" });
    setFacturas((prev) => prev.filter((f) => f.id !== id));
  }

  const visibles = useMemo(
    () => facturas.filter(ESTADOS.find((e) => e.value === estadoValue)?.test ?? (() => true)),
    [facturas, estadoValue]
  );
  const listItems = useMemo(
    () => visibles.map((f) => ({ id: f.id, href: "/admin/facturas" })),
    [visibles]
  );
  useKeyboardList(listItems, "/admin/facturas");
  const { activeId } = useAdminKeyboardContext();

  const total = visibles.reduce((s, f) => s + f.total, 0);
  const sinViaje = facturas.filter((f) => !f.viajeId).length;
  const exportUrl = `/api/facturas/export?movimiento=${movimiento}${mes ? `&mes=${mes}` : ""}`;

  return (
    <PageContainer>
      <PageHeader
        title="Facturas"
        description={
          <>
            {visibles.length} comprobantes · Total:{" "}
            <span className="font-semibold text-[#1E3A5F]">${total.toLocaleString("es-AR")}</span>
            {sinViaje > 0 && (
              <span className="ml-2 text-amber-600 font-medium">· {sinViaje} sin viaje vinculado</span>
            )}
          </>
        }
        actions={
          <>
          <Link href="/admin/facturas/importar" className={actionClass("secondary")}>
            Importar de ARCA
          </Link>
          <a href={exportUrl} className={actionClass("secondary")}>
            <Download aria-hidden /> Exportar CSV del mes
          </a>
          <AccionPrincipal href="/admin/facturar" label="Factura" />
          </>
        }
      />

      {/* Filtros + importar */}
      <Panel className="mb-6 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="facturas-mes" className="text-xs text-acero uppercase tracking-wider font-medium">Período</label>
            <input
              id="facturas-mes"
              type="month"
              value={mes}
              onChange={(e) => router.replace(hrefCon(pathname, params, "mes", e.target.value), { scroll: false })}
              className={iCls}
            />
          </div>
          <FiltroChips
            ruta={pathname}
            params={{ ...params, estado: undefined }}
            param="mov"
            label="Movimiento"
            tone="navy"
            activo={movimiento === "recibida" ? "recibida" : ""}
            chips={MOVIMIENTOS}
            className="mx-0 px-0"
          />
        </div>
        <FiltroChips
          ruta={pathname}
          params={params}
          param="estado"
          label="Estado"
          activo={estadoValue}
          chips={estados.map((e) => ({ value: e.value, label: e.label, count: facturas.filter(e.test).length }))}
        />

        <div className="border-t border-gray-100 pt-3">
          <button
            onClick={() => setShowImport((v) => !v)}
            className="flex items-center gap-2 text-xs text-acero hover:text-navy-light transition-colors"
          >
            <span className={`transition-transform ${showImport ? "rotate-90" : ""}`}>▶</span>
            Importar CSV de ARCA
            {importMsg && <span className="ml-2">{importMsg}</span>}
          </button>
          {showImport && (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-acero">
                En ARCA: <strong>Mis Comprobantes → {movimiento === "emitida" ? "Emitidos" : "Recibidos"} → Exportar → Excel</strong>.
                Abrí en Excel / LibreOffice y guardá como <em>CSV separado por punto y coma</em>.
                Los registros ya importados se omiten automáticamente.
              </p>
              <div className="flex items-center gap-3 flex-wrap">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.txt"
                  className="text-xs text-acero file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-[#F8F8F4] file:text-[#1E3A5F] hover:file:bg-gray-200"
                />
                <button
                  onClick={handleImport}
                  disabled={importing}
                  className="text-xs bg-[#1E3A5F] text-white font-semibold px-4 py-2 rounded hover:bg-[#0F1A2E] transition-colors disabled:opacity-60"
                >
                  {importing ? "Importando..." : "Importar"}
                </button>
              </div>
            </div>
          )}
        </div>
      </Panel>

      {/* Tabla */}
      {loading ? (
        <LoadingState />
      ) : visibles.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="Sin comprobantes para el período seleccionado"
          description="Cambiá el período o importá el CSV de ARCA desde el panel de arriba."
        />
      ) : (
        <TableShell>
            <table className={tableCls}>
              <TableHead headers={["Fecha", "Tipo", "Número", "CUIT / Razón Social", "Neto", "IVA", "Total", "Viaje vinculado", ""]} />
              <tbody className={tbodyCls}>
                {visibles.map((f) => (
                  <tr key={f.id} className={rowCls(activeId === f.id, activeId !== f.id && !f.viajeId ? "bg-amber-50/40" : "")}>
                    <td className="px-4 py-3 text-xs text-acero whitespace-nowrap">
                      {new Date(f.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" })}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-navy">{f.tipo}</td>
                    <td className="px-4 py-3 text-xs font-mono text-acero">
                      {f.puntoVenta}-{f.numero}
                      {f.cae && (
                        <div
                          className={`mt-0.5 text-[10px] font-sans font-semibold ${
                            f.arcaAmbiente === "homologacion" ? "text-amber-700" : "text-green-700"
                          }`}
                          title={`CAE ${f.cae}`}
                        >
                          {f.arcaAmbiente === "homologacion" ? "CAE de prueba" : "CAE ✓"}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs text-navy font-medium">{f.nombreCliente ?? f.razonSocial}</div>
                      <div className="text-xs text-acero">{f.cuit}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-right text-acero">
                      ${f.montoNeto.toLocaleString("es-AR")}
                    </td>
                    <td className="px-4 py-3 text-xs text-right text-acero">
                      ${f.iva.toLocaleString("es-AR")}
                    </td>
                    <td className="px-4 py-3 text-sm font-semibold text-navy text-right whitespace-nowrap">
                      ${f.total.toLocaleString("es-AR")}
                    </td>
                    <td className="px-4 py-2 min-w-[220px]">
                      <select
                        value={f.viajeId ?? ""}
                        onChange={(e) => linkViaje(f.id, e.target.value)}
                        className={`w-full text-xs border rounded px-2 py-1 focus:outline-none focus:border-[#C9A84C] transition-colors ${
                          f.viajeId
                            ? "border-green-200 bg-green-50 text-green-800"
                            : "border-amber-200 bg-amber-50 text-amber-700"
                        }`}
                      >
                        <option value="">— Sin viaje —</option>
                        {viajes.map((v) => (
                          <option key={v.id} value={v.id}>{v.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => deleteFactura(f.id)}
                        className="text-xs text-red-400 hover:text-red-600"
                      >
                        Borrar
                      </button>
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

const iCls = "border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#C9A84C] transition-colors text-navy";
