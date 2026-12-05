"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2, Camera, Car, CheckCircle2, Download, Eye, FileUp, Loader2, Pencil, Search, Share2, Trash2, User, X, XCircle,
} from "lucide-react";
import { Input, Select } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { ActionButton } from "@/components/ui/action";
import { achicarFoto } from "@/lib/imagen-cliente";
import {
  ESTADO_VTO_COLOR, ESTADO_VTO_LABEL, estadoVencimiento, fechaCorta, labelTipo, textoDias, TIPOS_DOCUMENTO,
} from "@/lib/vencimientos";
import { cn } from "@/lib/utils";

export type DocExplorer = {
  id: string;
  tipo: string;
  nombre: string;
  emisor: string | null;
  numero: string | null;
  fecha: string | null;
  vencimiento: string | null;
  notas: string | null;
  textoBusqueda: string | null;
  url: string | null;
  tieneArchivo: boolean;
  createdAt: string;
  empleado: { id: string; nombre: string; apellido: string | null } | null;
  vehiculo: { id: string; patente: string; modelo: string } | null;
};
type Opt = { id: string; label: string };

// Palabras con las que se suele buscar cada tipo.
const SINONIMOS: Record<string, string> = {
  seguro_vehiculo: "poliza seguro cobertura recibo",
  vtv: "rto revision tecnica verificacion",
  cedula: "cedula verde azul titulo",
  licencia_profesional: "licencia registro carnet conducir lintin",
  psicoaptitud: "psicofisico psicotecnico apto",
  art: "art nomina riesgos trabajo cobertura clausula no repeticion",
  f931: "931 f931 formulario cargas sociales sueldos aportes",
  constancia_arca: "afip arca cuit constancia inscripcion",
  seguro_carga: "seguro carga responsabilidad civil rc flota poliza",
  credencial_tpr: "tpr terminal credencial ingreso permiso",
  recibo_sueldo: "recibo sueldo haberes",
  dni: "dni documento identidad",
  alta_temprana: "alta temprana arca",
  seguro_vida: "seguro vida",
  seguro_ap: "ap accidentes personales seguro chofer",
  matafuego: "matafuego extintor",
};

const norm = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

type Categoria = "vehiculo" | "personal" | "empresa";
function categoria(d: DocExplorer): Categoria {
  if (d.vehiculo) return "vehiculo";
  if (d.empleado) return "personal";
  const a = TIPOS_DOCUMENTO[d.tipo]?.aplica;
  return a === "vehiculo" ? "vehiculo" : a === "chofer" ? "personal" : "empresa";
}
const ICONO: Record<Categoria, typeof Car> = { vehiculo: Car, personal: User, empresa: Building2 };

const nombreEmpleado = (e: DocExplorer["empleado"]) => (e ? `${e.apellido ? `${e.apellido}, ` : ""}${e.nombre}` : "");

/** Puntaje de búsqueda: cada palabra tiene que estar; pesa más si está en el nombre, tipo o vínculo. */
function puntaje(d: DocExplorer, palabras: string[]): number {
  if (!palabras.length) return 1;
  const fuerte = norm([d.nombre, labelTipo(d.tipo), SINONIMOS[d.tipo], d.vehiculo?.patente, nombreEmpleado(d.empleado), d.emisor, d.numero].join(" "));
  const debil = norm([d.textoBusqueda, d.notas, d.vehiculo?.modelo].join(" "));
  const fuerteC = fuerte.replace(/\s/g, "");
  const debilC = debil.replace(/\s/g, "");
  let total = 0;
  for (const p of palabras) {
    if (fuerte.includes(p) || fuerteC.includes(p)) total += 3;
    else if (debil.includes(p) || debilC.includes(p)) total += 1;
    else return 0;
  }
  return total;
}

type Subida = { id: number; nombre: string; estado: "subiendo" | "ok" | "error"; detalle?: string; href?: string };

export default function DocumentosExplorer({
  documentos: inicial,
  vehiculos,
  empleados,
}: {
  documentos: DocExplorer[];
  vehiculos: Opt[];
  empleados: Opt[];
}) {
  const router = useRouter();
  const [docs, setDocs] = useState(inicial);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<"" | Categoria | "alerta">("");
  const [subidas, setSubidas] = useState<Subida[]>([]);
  const [arrastrando, setArrastrando] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const contador = useRef(0);

  const visibles = useMemo(() => {
    const palabras = norm(q).split(" ").filter(Boolean);
    return docs
      .map((d) => ({ d, p: puntaje(d, palabras) }))
      .filter(({ d, p }) => {
        if (!p) return false;
        if (cat === "alerta") {
          const e = estadoVencimiento(d.vencimiento, d.tipo).estado;
          return e === "vencido" || e === "por_vencer";
        }
        return !cat || categoria(d) === cat;
      })
      .sort((a, b) => b.p - a.p || b.d.createdAt.localeCompare(a.d.createdAt))
      .map(({ d }) => d);
  }, [docs, q, cat]);

  const alertas = useMemo(
    () => docs.filter((d) => ["vencido", "por_vencer"].includes(estadoVencimiento(d.vencimiento, d.tipo).estado)).length,
    [docs]
  );

  async function subirArchivos(files: FileList | File[]) {
    const lista = [...files];
    for (const f of lista) {
      const id = ++contador.current;
      setSubidas((s) => [{ id, nombre: f.name, estado: "subiendo" as const }, ...s].slice(0, 20));
      const fin = (estado: Subida["estado"], detalle: string, href?: string) =>
        setSubidas((s) => s.map((x) => (x.id === id ? { ...x, estado, detalle, href } : x)));
      try {
        let archivo: Blob = f;
        if (f.type.startsWith("image/")) archivo = await achicarFoto(f, 2400, 0.88);
        else if (f.type !== "application/pdf") throw new Error("Solo PDF, JPG o PNG");
        if (archivo.size > 4 * 1024 * 1024) throw new Error("Supera 4 MB");
        const fd = new FormData();
        fd.append("archivo", archivo, f.name);
        const res = await fetch("/api/documentos/subir", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
        if (data.derivado) {
          // EIR o ticket de pesada: quedó en su sección, no en Documentos.
          fin(data.leido ? "ok" : "error", `${data.resumen}${data.leido ? "" : " — no se pudieron leer los datos"}`, data.href);
          continue;
        }
        const nuevo: DocExplorer = {
          id: data.id, tipo: data.tipo, nombre: data.nombre, emisor: data.emisor, numero: data.numero,
          fecha: data.fecha, vencimiento: data.vencimiento, notas: data.notas, textoBusqueda: data.textoBusqueda,
          url: data.url, tieneArchivo: true, createdAt: data.createdAt, empleado: data.empleado, vehiculo: data.vehiculo,
        };
        setDocs((ds) => [nuevo, ...ds]);
        const a = [
          labelTipo(nuevo.tipo),
          nuevo.vehiculo?.patente,
          nombreEmpleado(nuevo.empleado),
          nuevo.vencimiento && `vence ${fechaCorta(nuevo.vencimiento)}`,
        ].filter(Boolean).join(" · ");
        fin(data.aviso ? "error" : "ok", data.aviso ? `${nuevo.nombre} — ${data.aviso}` : `${nuevo.nombre} — ${a}`);
        if (data.aviso) setEditando(nuevo.id);
      } catch (e) {
        fin("error", e instanceof Error ? e.message : "No se pudo subir");
      }
    }
    router.refresh();
  }

  async function borrar(d: DocExplorer) {
    if (!confirm(`¿Borrar "${d.nombre}"? No se puede deshacer.`)) return;
    const res = await fetch(`/api/documentos/${d.id}`, { method: "DELETE" });
    if (res.ok) setDocs((ds) => ds.filter((x) => x.id !== d.id));
    else alert("No se pudo borrar");
  }

  return (
    <div className="space-y-4">
      {/* Buscador */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-acero" aria-hidden />
        <Input
          type="search"
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscá: chofer, patente, ART, póliza, VTV, 931, licencia…"
          aria-label="Buscar documento"
          className="h-12 pl-12 pr-10 text-base"
        />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label="Borrar búsqueda" className="absolute right-3 top-1/2 -translate-y-1/2 text-acero hover:text-navy">
            <X className="size-5" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {([
          ["", "Todos", docs.length],
          ["vehiculo", "Vehículos", null],
          ["personal", "Personal", null],
          ["empresa", "Empresa", null],
          ["alerta", "Vencidos / por vencer", alertas],
        ] as const).map(([k, label, n]) => (
          <button
            key={k}
            type="button"
            onClick={() => setCat(k)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-semibold",
              cat === k ? "border-navy bg-navy text-oro" : "border-navy/15 bg-white text-navy hover:border-navy/40",
              k === "alerta" && n ? "border-amber-300" : ""
            )}
          >
            {label}{n ? ` · ${n}` : ""}
          </button>
        ))}
      </div>

      {/* Subida: foto con la cámara del celular o archivos (arrastrar o elegir) */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_1fr]">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-navy px-5 py-4 text-sm font-semibold text-oro hover:bg-navy-light sm:hidden">
          <Camera className="size-5" aria-hidden /> Sacar foto de un documento
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => { if (e.target.files?.length) void subirArchivos(e.target.files); e.target.value = ""; }}
          />
        </label>
        <label
          onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
          onDragLeave={() => setArrastrando(false)}
          onDrop={(e) => { e.preventDefault(); setArrastrando(false); if (e.dataTransfer.files.length) void subirArchivos(e.dataTransfer.files); }}
          className={cn(
            "flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed px-4 py-4 transition-colors sm:col-span-2",
            arrastrando ? "border-oro bg-oro/10" : "border-oro/40 bg-blanco hover:border-oro"
          )}
        >
          <FileUp className="size-7 shrink-0 text-oro" aria-hidden />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-navy">Subir fotos o archivos (podés elegir varios)</span>
            <span className="block text-xs text-acero">
              ART, F.931, pólizas, VTV, licencias, cédulas… y también EIR y tickets de pesada, que van solos a su sección.
              El sistema reconoce qué es, de quién es y cuándo vence. PDF, JPG o PNG hasta 4 MB.
            </span>
          </span>
          <input
            type="file"
            multiple
            className="sr-only"
            accept="application/pdf,image/*,.pdf,.jpg,.jpeg,.png"
            onChange={(e) => { if (e.target.files?.length) void subirArchivos(e.target.files); e.target.value = ""; }}
          />
        </label>
      </div>

      {subidas.length > 0 && (
        <ul className="space-y-1.5">
          {subidas.map((s) => (
            <li key={s.id} className="flex items-start gap-2 rounded-lg border border-navy/8 bg-white px-3 py-2 text-xs">
              {s.estado === "subiendo" ? (
                <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-oro" aria-hidden />
              ) : s.estado === "ok" ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600" aria-hidden />
              ) : (
                <XCircle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
              )}
              <span className="min-w-0 text-navy">
                {s.estado === "subiendo" ? `Leyendo ${s.nombre}…` : s.detalle}
                {s.href && (
                  <> · <a href={s.href} className="font-semibold text-navy-light underline">Ver</a></>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Resultados */}
      <p className="text-xs text-acero">
        {q || cat ? `${visibles.length} de ${docs.length} documentos` : `${docs.length} documentos`}
      </p>
      <ul className="space-y-2">
        {visibles.map((d) => (
          <FilaDocumento
            key={d.id}
            d={d}
            editando={editando === d.id}
            onEditar={() => setEditando(editando === d.id ? null : d.id)}
            onGuardado={(nuevo) => { setDocs((ds) => ds.map((x) => (x.id === nuevo.id ? nuevo : x))); setEditando(null); }}
            onBorrar={() => borrar(d)}
            vehiculos={vehiculos}
            empleados={empleados}
          />
        ))}
        {visibles.length === 0 && (
          <li className="rounded-xl border border-navy/8 bg-white px-4 py-8 text-center text-sm text-acero">
            {docs.length ? "Ningún documento coincide con la búsqueda." : "Todavía no hay documentos: subí el primero arriba."}
          </li>
        )}
      </ul>
    </div>
  );
}

function FilaDocumento({
  d, editando, onEditar, onGuardado, onBorrar, vehiculos, empleados,
}: {
  d: DocExplorer;
  editando: boolean;
  onEditar: () => void;
  onGuardado: (d: DocExplorer) => void;
  onBorrar: () => void;
  vehiculos: Opt[];
  empleados: Opt[];
}) {
  const [compartiendo, setCompartiendo] = useState(false);
  const Icono = ICONO[categoria(d)];
  const vto = d.vencimiento ? estadoVencimiento(d.vencimiento, d.tipo) : null;
  const href = `/api/documentos/${d.id}/archivo`;
  const vinculo = d.vehiculo ? d.vehiculo.patente : d.empleado ? nombreEmpleado(d.empleado) : "Empresa";

  async function compartir() {
    // Abre el menú de compartir del propio celular (lo manda el usuario, el sistema no envía nada).
    setCompartiendo(true);
    try {
      const res = await fetch(href);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const ext = blob.type === "application/pdf" ? "pdf" : blob.type === "image/png" ? "png" : "jpg";
      const file = new File([blob], `${d.nombre.replace(/[^\w\s.-]+/g, "").slice(0, 60) || "documento"}.${ext}`, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: d.nombre });
      else window.open(`${href}?descargar=1`, "_blank");
    } catch {
      /* cancelado por el usuario */
    } finally {
      setCompartiendo(false);
    }
  }

  return (
    <li className="rounded-xl border border-navy/8 bg-white shadow-[0_1px_2px_rgba(15,26,46,0.04)]">
      <div className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-navy/5 text-navy">
          <Icono className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-navy">{d.nombre}</p>
          <p className="truncate text-xs text-acero">
            {[labelTipo(d.tipo), vinculo, d.emisor, d.numero && `N° ${d.numero}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        {vto && (
          <Pill
            className={ESTADO_VTO_COLOR[vto.estado]}
            title={`${textoDias(vto.dias)}. Pasa a "por vencer" ${TIPOS_DOCUMENTO[d.tipo]?.alertaDias ?? 30} días antes.`}
          >
            {ESTADO_VTO_LABEL[vto.estado]} · {fechaCorta(d.vencimiento)}
            {vto.estado !== "vigente" && vto.dias != null && <span className="font-normal"> · {textoDias(vto.dias)}</span>}
          </Pill>
        )}
        <div className="flex w-full items-center gap-1 sm:w-auto">
          {d.tieneArchivo ? (
            <>
              <a
                href={`${href}?descargar=1`}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-navy px-4 text-sm font-semibold text-oro hover:bg-navy-light sm:flex-none"
              >
                <Download className="size-4" aria-hidden /> Descargar
              </a>
              <button type="button" onClick={compartir} disabled={compartiendo} title="Compartir desde este dispositivo" aria-label="Compartir"
                className="inline-flex size-10 items-center justify-center rounded-lg text-navy hover:bg-navy/5">
                {compartiendo ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />}
              </button>
              <a href={href} target="_blank" rel="noopener noreferrer" title="Ver" aria-label="Ver"
                className="inline-flex size-10 items-center justify-center rounded-lg text-navy hover:bg-navy/5">
                <Eye className="size-4" />
              </a>
            </>
          ) : d.url && /^https?:\/\//i.test(d.url) ? (
            <a href={d.url} target="_blank" rel="noopener noreferrer"
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-navy px-4 text-sm font-semibold text-oro sm:flex-none">
              <Eye className="size-4" aria-hidden /> Abrir link
            </a>
          ) : (
            <span className="px-2 text-xs text-acero">Sin archivo</span>
          )}
          <button type="button" onClick={onEditar} title="Editar" aria-label="Editar"
            className={cn("inline-flex size-10 items-center justify-center rounded-lg hover:bg-navy/5", editando ? "text-oro" : "text-acero")}>
            <Pencil className="size-4" />
          </button>
          <button type="button" onClick={onBorrar} title="Borrar" aria-label="Borrar"
            className="inline-flex size-10 items-center justify-center rounded-lg text-red-400 hover:bg-red-50 hover:text-red-600">
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
      {editando && <EditarDocumento d={d} onGuardado={onGuardado} vehiculos={vehiculos} empleados={empleados} />}
    </li>
  );
}

function EditarDocumento({
  d, onGuardado, vehiculos, empleados,
}: {
  d: DocExplorer;
  onGuardado: (d: DocExplorer) => void;
  vehiculos: Opt[];
  empleados: Opt[];
}) {
  const [f, setF] = useState({
    nombre: d.nombre,
    tipo: d.tipo,
    vencimiento: d.vencimiento ? d.vencimiento.slice(0, 10) : "",
    vehiculoId: d.vehiculo?.id ?? "",
    empleadoId: d.empleado?.id ?? "",
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      const res = await fetch(`/api/documentos/${d.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(f),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      const veh = vehiculos.find((v) => v.id === f.vehiculoId);
      const emp = empleados.find((x) => x.id === f.empleadoId);
      onGuardado({
        ...d,
        nombre: f.nombre,
        tipo: f.tipo,
        vencimiento: data.vencimiento ?? null,
        vehiculo: veh ? { id: veh.id, patente: veh.label.split(" · ")[0], modelo: veh.label.split(" · ").slice(1).join(" · ") } : null,
        empleado: emp ? { id: emp.id, nombre: emp.label, apellido: null } : null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="grid grid-cols-1 gap-2 border-t border-navy/6 bg-blanco/60 px-3 py-3 sm:grid-cols-2 sm:px-4 lg:grid-cols-[2fr_1.5fr_1fr_1fr_1fr_auto]">
      <Input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} aria-label="Nombre" required maxLength={200} />
      <Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} aria-label="Tipo">
        {Object.entries(TIPOS_DOCUMENTO).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
      </Select>
      <Input type="date" value={f.vencimiento} onChange={(e) => setF({ ...f, vencimiento: e.target.value })} aria-label="Vencimiento" title="Vencimiento" />
      <Select value={f.vehiculoId} onChange={(e) => setF({ ...f, vehiculoId: e.target.value })} aria-label="Vehículo">
        <option value="">Sin vehículo</option>
        {vehiculos.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
      </Select>
      <Select value={f.empleadoId} onChange={(e) => setF({ ...f, empleadoId: e.target.value })} aria-label="Empleado">
        <option value="">Sin empleado</option>
        {empleados.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
      </Select>
      <ActionButton type="submit" disabled={guardando}>{guardando ? "…" : "Guardar"}</ActionButton>
      {error && <p role="alert" className="text-xs text-red-600 sm:col-span-2 lg:col-span-6">{error}</p>}
    </form>
  );
}
