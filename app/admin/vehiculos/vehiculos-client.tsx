"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useKeyboardList } from "@/lib/hooks/useKeyboardList";
import { useAdminKeyboardContext } from "@/lib/hooks/useAdminKeyboard";
import { ArrowDown, ArrowUp, ArrowUpDown, Car, ChevronRight, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { ActionLink } from "@/components/ui/action";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/form";
import { TableShell, rowCls, tableCls, tbodyCls, thCls, theadRowCls } from "@/components/ui/table-shell";
import { Pill } from "@/components/ui/pill";
import { cn } from "@/lib/utils";
import { claveCompania } from "@/lib/companias";
import { hrefVehiculo } from "@/lib/vehiculo-url";
import type { EstadoSeguro } from "@/lib/documento-vehiculo";
import { esRemolque, TIPOS_VEHICULO } from "@/lib/constants";
import TelepaseModal from "./telepase-modal";

const SEGURO_PILL: Record<EstadoSeguro["estado"], { txt: string; tone: "success" | "warning" | "danger" }> = {
  al_dia: { txt: "Al día", tone: "success" },
  por_vencer: { txt: "Por vencer", tone: "warning" },
  vencido: { txt: "Vencido", tone: "danger" },
  sin_seguro: { txt: "Sin póliza", tone: "danger" },
  sin_cupones: { txt: "Sin cupones", tone: "warning" },
  impago: { txt: "Cuota impaga", tone: "danger" },
};
// Para ordenar por seguro: primero lo que necesita atención.
const SEGURO_ORDEN: Record<EstadoSeguro["estado"], number> = { sin_seguro: 0, vencido: 1, impago: 2, sin_cupones: 3, por_vencer: 4, al_dia: 5 };

type Vehiculo = {
  id: string; patente: string; marca: string; modelo: string;
  anio: number | null; tipo: string; activo: boolean;
  motor?: string | null; chasis?: string | null; ciaSeguro?: string | null;
  seguro?: EstadoSeguro;
  tpr?: string | null;
  telepase?: string | null;
  telepaseAlta?: Date | string | null;
  choferes?: Chofer[];
};
type Chofer = { id: string; nombre: string; apellido: string | null };
type Empleado = Chofer & { vehiculoId: string | null; acopladoId: string | null };

const nombreChofer = (c: Chofer) => (c.apellido ? `${c.apellido}, ${c.nombre}` : c.nombre);

type Columna = "patente" | "marca" | "tpr" | "chofer" | "telepase" | "seguro" | "activo";
const COLUMNAS: { key: Columna; label: string; className?: string }[] = [
  { key: "patente", label: "Patente" },
  { key: "marca", label: "Vehículo" },
  { key: "tpr", label: "TPR", className: "hidden md:table-cell" },
  { key: "chofer", label: "Chofer" },
  { key: "telepase", label: "TelePASE", className: "hidden sm:table-cell" },
  { key: "seguro", label: "Seguro" },
  { key: "activo", label: "Estado" },
];
const TPR_ORDEN: Record<string, number> = { no_registrado: 0, pendiente: 1, habilitado: 3, no_va: 4 };

/** Minúsculas, sin tildes ni puntuación: "SEGUROS B. RIVADAVIA COOP. LTDA." ≈ "Seguros B Rivadavia Coop Ltda". */
const norm = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const compacto = (s: string | null | undefined) => norm(s).replace(/\s/g, "");

// Lo mismo que muestra la ficha: el campo "Compañía de seguro" (o la de la póliza si está vacío).
const companiaDe = (v: Vehiculo) => v.ciaSeguro || v.seguro?.compania || null;


/**
 * Búsqueda: cada palabra tiene que aparecer en algún dato del vehículo (patente, marca, modelo,
 * tipo, año, motor, chasis, compañía, chofer o TelePASE). La patente se compara sin espacios ("ag 990" → AG990WS).
 */
function coincide(v: Vehiculo, q: string): boolean {
  const palabras = norm(q).split(" ").filter(Boolean);
  if (!palabras.length) return true;
  if (compacto(v.patente).includes(compacto(q))) return true;
  const texto = norm([v.patente, v.marca, v.modelo, v.tipo, v.anio, v.motor, v.chasis, companiaDe(v), v.telepase, ...(v.choferes ?? []).map(nombreChofer)].join(" "));
  const textoCompacto = texto.replace(/\s/g, "");
  return palabras.every((p) => texto.includes(p) || textoCompacto.includes(p));
}

function valorOrden(v: Vehiculo, col: Columna): string | number {
  switch (col) {
    case "patente": return v.patente;
    case "marca": return norm(`${v.marca} ${v.modelo}`);
    case "tpr": return TPR_ORDEN[v.tpr ?? ""] ?? 2; // sin indicar, entre pendiente y habilitado
    case "chofer": return v.choferes?.length ? norm(nombreChofer(v.choferes[0])) : "￿"; // sin chofer al final
    case "telepase": return v.telepase || "￿";
    case "seguro":
      // Estado y, dentro del mismo estado, el que vence antes primero.
      return SEGURO_ORDEN[v.seguro?.estado ?? "sin_seguro"] * 1e13 + (v.seguro?.vence ? new Date(v.seguro.vence).getTime() : 0);
    case "activo": return v.activo ? 0 : 1;
  }
}

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { timeZone: "UTC" });

type InfoDocux = { fecha: string; sinAdmin: string[]; cambios: number } | null;

export default function VehiculosClient({
  vehiculos: initial,
  empleados: empleadosIniciales = [],
  docux,
}: {
  vehiculos: Vehiculo[];
  empleados?: Empleado[];
  docux?: InfoDocux;
}) {
  const [base, setVehiculos] = useState<Vehiculo[]>(initial);
  const [empleados, setEmpleados] = useState<Empleado[]>(empleadosIniciales);
  const [telepaseDe, setTelepaseDe] = useState<Vehiculo | null>(null);
  const [verFiltros, setVerFiltros] = useState(false); // en el celular los filtros van plegados
  // Choferes de cada vehículo: los que lo tienen como camión/tractor o como semi/acoplado.
  const vehiculos = useMemo(
    () =>
      base.map((v) => ({
        ...v,
        choferes: empleados
          .filter((e) => e.vehiculoId === v.id || e.acopladoId === v.id)
          .sort((a, b) => nombreChofer(a).localeCompare(nombreChofer(b), "es")),
      })),
    [base, empleados]
  );
  const [q, setQ] = useState("");
  const [compania, setCompania] = useState("");
  const [seguro, setSeguro] = useState("");
  const [estado, setEstado] = useState("");
  const [tipo, setTipo] = useState("");
  const [tpr, setTpr] = useState("");
  const [orden, setOrden] = useState<{ col: Columna; dir: "asc" | "desc" }>({ col: "patente", dir: "asc" });

  // Opciones de compañía agrupando variantes del mismo nombre; se muestra la más larga.
  const companias = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of vehiculos) {
      const c = companiaDe(v);
      if (!c) continue;
      const k = claveCompania(c);
      if (!m.has(k) || c.length > m.get(k)!.length) m.set(k, c);
    }
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [vehiculos]);
  const tipos = useMemo(() => [...new Set(vehiculos.map((v) => v.tipo))].sort((a, b) => a.localeCompare(b, "es")), [vehiculos]);

  const visibles = useMemo(() => {
    const out = vehiculos.filter((v) => {
      if (!coincide(v, q)) return false;
      if (compania === "_sin" ? !!companiaDe(v) : compania && claveCompania(companiaDe(v)) !== compania) return false;
      const es = v.seguro?.estado ?? "sin_seguro";
      if (seguro === "atencion" ? es === "al_dia" : seguro && es !== seguro) return false;
      if (estado === "activo" && !v.activo) return false;
      if (estado === "inactivo" && v.activo) return false;
      if (tipo && v.tipo !== tipo) return false;
      if (tpr === "_sin" ? !!v.tpr : tpr && v.tpr !== tpr) return false;
      return true;
    });
    const signo = orden.dir === "asc" ? 1 : -1;
    return out.sort((a, b) => {
      const x = valorOrden(a, orden.col);
      const y = valorOrden(b, orden.col);
      const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "es", { numeric: true });
      return r * signo || a.patente.localeCompare(b.patente);
    });
  }, [vehiculos, q, compania, seguro, estado, tipo, tpr, orden]);

  const listItems = useMemo(
    () => visibles.map((v) => ({ id: v.id, href: hrefVehiculo(v.patente) })),
    [visibles]
  );
  useKeyboardList(listItems, "/admin/vehiculos");
  const { activeId } = useAdminKeyboardContext();

  const hayFiltros = !!(q || compania || seguro || estado || tipo || tpr);
  const cantFiltros = [compania, seguro, estado, tipo, tpr].filter(Boolean).length;
  function limpiar() {
    setQ(""); setCompania(""); setSeguro(""); setEstado(""); setTipo(""); setTpr("");
  }

  function ordenarPor(col: Columna) {
    setOrden((o) => (o.col === col ? { col, dir: o.dir === "asc" ? "desc" : "asc" } : { col, dir: "asc" }));
  }

  async function cambiarTpr(v: Vehiculo, tpr: string) {
    const antes = v.tpr ?? null;
    setVehiculos((prev) => prev.map((x) => (x.id === v.id ? { ...x, tpr: tpr || null } : x)));
    const res = await fetch(`/api/vehiculos/${v.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tpr }),
    });
    if (!res.ok) {
      setVehiculos((prev) => prev.map((x) => (x.id === v.id ? { ...x, tpr: antes } : x)));
      alert("No se pudo guardar el estado en TPR");
    }
  }

  /**
   * Asigna un chofer al vehículo, o lo quita (quitar = true). Un semi/acoplado va al lugar de
   * "semi" del chofer y cualquier otro vehículo al de "camión / tractor": así tiene uno de cada uno.
   */
  async function asignarChofer(empleadoId: string, v: Vehiculo, quitar = false) {
    const emp = empleados.find((e) => e.id === empleadoId);
    if (!emp) return;
    const cambios: Partial<Pick<Empleado, "vehiculoId" | "acopladoId">> = {};
    if (quitar) {
      if (emp.vehiculoId === v.id) cambios.vehiculoId = null;
      if (emp.acopladoId === v.id) cambios.acopladoId = null;
    } else {
      // Nunca se saca otro vehículo sin preguntar: el chofer tiene un lugar para el tractor y otro para el semi.
      const semi = esRemolque(v.tipo);
      const actualId = semi ? emp.acopladoId : emp.vehiculoId;
      const actual = actualId ? vehiculos.find((x) => x.id === actualId) : null;
      if (actual) {
        const lugar = semi ? "semi/acoplado" : "camión/tractor";
        const ok = confirm(
          `${nombreChofer(emp)} ya tiene como ${lugar} a ${actual.patente} (tipo: ${actual.tipo}).\n\n` +
            `Aceptar: ${v.patente} lo reemplaza y ${actual.patente} queda sin este chofer.\n` +
            `Cancelar: no se cambia nada. Si uno de los dos no es un ${lugar}, corregí su tipo en la columna Vehículo.`
        );
        if (!ok) return;
      }
      if (semi) cambios.acopladoId = v.id;
      else cambios.vehiculoId = v.id;
    }
    const res = await fetch(`/api/empleados/${empleadoId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cambios),
    }).catch(() => null);
    if (!res?.ok) {
      alert("No se pudo guardar el chofer");
      return;
    }
    setEmpleados((prev) => prev.map((e) => (e.id === empleadoId ? { ...e, ...cambios } : e)));
  }

  /** El modal ya guardó: se actualiza la fila. */
  function telepaseGuardado(id: string, telepase: string | null, telepaseAlta: string | null) {
    setVehiculos((prev) => prev.map((x) => (x.id === id ? { ...x, telepase, telepaseAlta } : x)));
    setTelepaseDe(null);
  }

  async function cambiarTipo(v: Vehiculo, tipo: string) {
    const antes = v.tipo;
    setVehiculos((prev) => prev.map((x) => (x.id === v.id ? { ...x, tipo } : x)));
    const res = await fetch(`/api/vehiculos/${v.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo }),
    }).catch(() => null);
    if (!res?.ok) {
      setVehiculos((prev) => prev.map((x) => (x.id === v.id ? { ...x, tipo: antes } : x)));
      alert("No se pudo guardar el tipo");
      return;
    }
    // Si el chofer lo tenía en el lugar equivocado (p. ej. un semi cargado como "Camión"), se acomoda.
    const semi = esRemolque(tipo);
    for (const e of empleados) {
      const enTractor = e.vehiculoId === v.id;
      const enSemi = e.acopladoId === v.id;
      if (semi ? !enTractor : !enSemi) continue;
      // Solo si el otro lugar está libre: si no, queda como estaba (nunca se le saca un vehículo).
      if (semi ? e.acopladoId : e.vehiculoId) continue;
      const cambios = semi ? { vehiculoId: null, acopladoId: v.id } : { acopladoId: null, vehiculoId: v.id };
      const r = await fetch(`/api/empleados/${e.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cambios),
      }).catch(() => null);
      if (r?.ok) setEmpleados((prev) => prev.map((x) => (x.id === e.id ? { ...x, ...cambios } : x)));
    }
  }

  async function toggleActivo(v: Vehiculo) {
    const res = await fetch(`/api/vehiculos/${v.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activo: !v.activo }),
    });
    if (res.ok) setVehiculos((prev) => prev.map((x) => (x.id === v.id ? { ...x, activo: !v.activo } : x)));
  }

  const conProblemas = vehiculos.filter((v) => v.activo && (v.seguro?.estado ?? "sin_seguro") !== "al_dia").length;

  return (
    <PageContainer>
      <PageHeader
        title="Vehículos"
        description={`Flota disponible para asignar a viajes · ${vehiculos.filter((v) => v.activo).length} activos de ${vehiculos.length}${conProblemas ? ` · ${conProblemas} con el seguro a revisar` : ""}`}
        actions={
          <ActionLink href="/admin/vehiculos/nuevo">
            <Plus aria-hidden /> Nuevo vehículo
          </ActionLink>
        }
      />

      <p className="-mt-2 mb-4 text-xs text-acero">
        {docux ? (
          <>
            Estado TPR leído de DocUX el{" "}
            {new Date(docux.fecha).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short" })}
            {docux.cambios ? ` · ${docux.cambios} cambio(s)` : ""}
            {docux.sinAdmin.length > 0 && (
              <span className="font-medium text-amber-700"> · En DocUX y no cargados acá: {docux.sinAdmin.join(", ")}</span>
            )}
          </>
        ) : (
          "Estado TPR cargado a mano (todavía no se sincronizó con DocUX)."
        )}
      </p>

      {vehiculos.length === 0 ? (
        <EmptyState
          icon={Car}
          title="Sin vehículos registrados"
          description="Cargá camiones, semis y acoplados para asignarlos a los viajes."
          action={<ActionLink href="/admin/vehiculos/nuevo">Nuevo vehículo</ActionLink>}
        />
      ) : (
        <>
          <div className="mb-3 grid grid-cols-1 gap-2 sm:mb-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(5,minmax(0,1fr))_auto]">
            <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
              <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-acero" aria-hidden />
              <Input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar dominio, marca, chofer, TelePASE…"
                aria-label="Buscar vehículo"
                className="pl-9"
              />
            </div>
              <button
                type="button"
                onClick={() => setVerFiltros((x) => !x)}
                aria-expanded={verFiltros}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-navy/10 bg-white px-3 text-xs font-semibold text-navy sm:hidden"
              >
                <SlidersHorizontal className="size-4" aria-hidden />
                Filtros{cantFiltros ? ` (${cantFiltros})` : ""}
              </button>
            </div>
            <div className={cn("grid-cols-2 gap-2 sm:contents", verFiltros ? "grid" : "hidden")}>
            <Select value={compania} onChange={(e) => setCompania(e.target.value)} aria-label="Compañía de seguro">
              <option value="">Todas las compañías</option>
              {companias.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              <option value="_sin">Sin compañía</option>
            </Select>
            <Select value={seguro} onChange={(e) => setSeguro(e.target.value)} aria-label="Estado del seguro">
              <option value="">Seguro: todos</option>
              <option value="atencion">A revisar (no al día)</option>
              <option value="al_dia">Al día</option>
              <option value="por_vencer">Por vencer</option>
              <option value="vencido">Vencido</option>
              <option value="sin_seguro">Sin póliza</option>
              <option value="impago">Cuota vencida sin pagar</option>
              <option value="sin_cupones">Sin cupones cargados</option>
            </Select>
            <Select value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado del vehículo">
              <option value="">Activos e inactivos</option>
              <option value="activo">Solo activos</option>
              <option value="inactivo">Solo inactivos</option>
            </Select>
            <Select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo de vehículo">
              <option value="">Todos los tipos</option>
              {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
            <Select value={tpr} onChange={(e) => setTpr(e.target.value)} aria-label="Estado en TPR">
              <option value="">TPR: todos</option>
              <option value="habilitado">Habilitado</option>
              <option value="pendiente">Pendiente</option>
              <option value="no_registrado">Falta alta</option>
              <option value="no_va">No entra a TPR</option>
              <option value="_sin">Sin indicar</option>
            </Select>
            {hayFiltros && (
              <button type="button" onClick={limpiar} className="inline-flex items-center justify-center gap-1 rounded-lg px-3 text-xs font-semibold text-acero hover:text-navy">
                <X className="size-3.5" aria-hidden /> Limpiar
              </button>
            )}
                      </div>
          </div>

          <TableShell footer={hayFiltros ? `${visibles.length} de ${vehiculos.length} vehículos` : undefined}>
            <table className={tableCls}>
              <thead>
                <tr className={theadRowCls}>
                  {COLUMNAS.map((c) => {
                    const activa = orden.col === c.key;
                    const Icono = !activa ? ArrowUpDown : orden.dir === "asc" ? ArrowUp : ArrowDown;
                    return (
                      <th
                        key={c.key}
                        className={cn(thCls, "p-0", c.className)}
                        aria-sort={activa ? (orden.dir === "asc" ? "ascending" : "descending") : "none"}
                      >
                        <button
                          type="button"
                          onClick={() => ordenarPor(c.key)}
                          className={cn("flex w-full items-center gap-1 px-4 py-3 uppercase tracking-wider hover:text-navy", activa && "text-navy")}
                        >
                          {c.label}
                          <Icono className={cn("size-3", !activa && "opacity-40")} aria-hidden />
                        </button>
                      </th>
                    );
                  })}
                  <th className={cn(thCls, "w-12")}><span className="sr-only">Abrir ficha</span></th>
                </tr>
              </thead>
              <tbody className={tbodyCls}>
                {visibles.map((v) => {
                  const href = hrefVehiculo(v.patente);
                  return (
                    <tr key={v.id} className={rowCls(activeId === v.id, !v.activo ? "opacity-60" : undefined)}>
                      <td className="px-4 py-3 font-mono font-semibold text-navy">
                        <Link href={href} className="hover:underline">{v.patente}</Link>
                      </td>
                      <td className="px-4 py-3 text-navy">
                        {v.marca} {v.modelo}
                        <span className="flex items-center gap-1 text-[11px] text-acero">
                          <select
                            value={v.tipo}
                            onChange={(e) => cambiarTipo(v, e.target.value)}
                            aria-label={`Tipo de ${v.patente}`}
                            title={esRemolque(v.tipo) ? "Va como semi/acoplado del chofer" : "Va como camión/tractor del chofer"}
                            className="cursor-pointer rounded border-0 bg-transparent p-0 text-[11px] text-acero focus:ring-1 focus:ring-oro"
                          >
                            {[...new Set([...TIPOS_VEHICULO, v.tipo])].map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                          {v.anio && <span>· {v.anio}</span>}
                        </span>
                        {(v.motor || v.chasis) && (
                          <span className="block text-[10px] text-acero">
                            {v.motor && `Motor: ${v.motor}`}{v.motor && v.chasis && " · "}{v.chasis && `Chasis: ${v.chasis}`}
                          </span>
                        )}
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <select
                          value={v.tpr ?? ""}
                          onChange={(e) => cambiarTpr(v, e.target.value)}
                          aria-label={`Estado en TPR de ${v.patente}`}
                          className={cn(
                            "max-w-full cursor-pointer rounded border-0 bg-transparent p-0 text-xs font-semibold focus:ring-1 focus:ring-oro",
                            v.tpr === "habilitado" ? "text-green-700" : v.tpr === "no_va" ? "text-acero" : v.tpr ? "text-amber-700" : "text-red-600"
                          )}
                        >
                          <option value="">Sin indicar</option>
                          <option value="habilitado">Habilitado</option>
                          <option value="pendiente">Pendiente</option>
                          <option value="no_registrado">Falta alta</option>
                          <option value="no_va">No entra</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <ul className="space-y-0.5">
                          {(v.choferes ?? []).map((c) => (
                            <li key={c.id} className="flex items-center gap-1 text-navy">
                              <span>{nombreChofer(c)}</span>
                              <button
                                type="button"
                                onClick={() => asignarChofer(c.id, v, true)}
                                aria-label={`Quitar a ${nombreChofer(c)} de ${v.patente}`}
                                title="Quitar chofer"
                                className="rounded text-acero hover:text-red-700"
                              >
                                <X className="size-3" aria-hidden />
                              </button>
                            </li>
                          ))}
                        </ul>
                        <select
                          value=""
                          onChange={(e) => e.target.value && asignarChofer(e.target.value, v)}
                          aria-label={`Asignar chofer a ${v.patente}`}
                          className={cn(
                            "block max-w-44 cursor-pointer rounded border-0 bg-transparent p-0 text-[11px] focus:ring-1 focus:ring-oro",
                            v.choferes?.length ? "text-acero" : "font-semibold text-amber-700"
                          )}
                        >
                          <option value="">{v.choferes?.length ? "+ otro chofer" : "Sin chofer · asignar"}</option>
                          {empleados
                            .filter((e) => e.vehiculoId !== v.id && e.acopladoId !== v.id)
                            .map((e) => {
                              // Lo que tiene hoy en el mismo lugar (tractor o semi) y va a reemplazarse.
                              const actual = esRemolque(v.tipo) ? e.acopladoId : e.vehiculoId;
                              const otro = actual ? vehiculos.find((x) => x.id === actual)?.patente : null;
                              return (
                                <option key={e.id} value={e.id}>
                                  {nombreChofer(e)}{otro ? ` (hoy en ${otro})` : ""}
                                </option>
                              );
                            })}
                        </select>
                      </td>
                      <td className="hidden px-4 py-3 text-xs sm:table-cell">
                        <button
                          type="button"
                          onClick={() => setTelepaseDe(v)}
                          title={v.telepase ? "Ver o cambiar el tag de TelePASE" : "Cargar el tag de TelePASE"}
                          className="rounded text-left hover:underline focus:outline-none focus:ring-1 focus:ring-oro"
                        >
                          {v.telepase ? (
                            <>
                              <span className="block font-mono text-navy">{v.telepase}</span>
                              <span className="block text-[10px] text-acero">{v.telepaseAlta ? `alta ${fecha(String(v.telepaseAlta))}` : "sin fecha de alta"}</span>
                            </>
                          ) : (
                            <span className="text-acero">+ Cargar tag</span>
                          )}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {v.seguro && (
                          <Pill
                            tone={SEGURO_PILL[v.seguro.estado].tone}
                            title={[
                              v.seguro.vence && `Póliza hasta ${fecha(v.seguro.vence)}`,
                              v.seguro.impagas ? `${v.seguro.impagas} cuota(s) vencida(s) sin pagar` : null,
                              v.seguro.proximo ? `Próxima cuota: ${fecha(v.seguro.proximo.vence)}` : v.seguro.cuotas.length ? "Cuotas pagas" : "Sin cupones cargados",
                              v.seguro.ultimoPago && `Último pago: ${fecha(v.seguro.ultimoPago)}`,
                            ].filter(Boolean).join(" · ")}
                          >
                            {SEGURO_PILL[v.seguro.estado].txt}
                            {v.seguro.vence && ` · ${fecha(v.seguro.vence)}`}
                          </Pill>
                        )}
                        <span className="mt-0.5 block text-acero">{companiaDe(v) ?? "Sin compañía"}</span>
                        {v.seguro?.companiaPoliza && (
                          <span className="block text-amber-700" title="La última póliza/recibo cargado es de otra compañía: revisá la ficha">
                            póliza: {v.seguro.companiaPoliza}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => toggleActivo(v)}
                          title={v.activo ? "Desactivar" : "Activar"}
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${v.activo ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-500"}`}
                        >
                          {v.activo ? "Activo" : "Inactivo"}
                        </button>
                      </td>
                      <td className="px-2 py-3 text-right">
                        <Link
                          href={href}
                          aria-label={`Ficha y documentos de ${v.patente}`}
                          title="Ficha y documentos"
                          className="inline-flex size-9 items-center justify-center rounded-lg text-navy hover:bg-oro/15"
                        >
                          <ChevronRight className="size-5" strokeWidth={3} aria-hidden />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {visibles.length === 0 && (
                  <tr>
                    <td colSpan={COLUMNAS.length + 1}>
                      <EmptyState
                        compact
                        icon={Search}
                        title="Ningún vehículo coincide"
                        description="Probá con otra búsqueda o limpiá los filtros."
                        action={<button type="button" onClick={limpiar} className="text-sm font-semibold text-navy-light hover:underline">Limpiar filtros</button>}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </TableShell>
        </>
      )}
      {telepaseDe && (
        <TelepaseModal
          vehiculo={{ ...telepaseDe, choferes: vehiculos.find((x) => x.id === telepaseDe.id)?.choferes.map(nombreChofer) ?? [] }}
          onCerrar={() => setTelepaseDe(null)}
          onGuardado={telepaseGuardado}
        />
      )}
    </PageContainer>
  );
}
