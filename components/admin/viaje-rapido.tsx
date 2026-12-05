"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, LoaderCircle, MessageCircle, Mic, Minus, Plus, Sparkles, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { TIPOS_CARGA, TIPOS_CONTENEDOR } from "@/lib/constants";
import {
  camposFaltantes,
  hoyArgentina,
  nombreEmpleado,
  PROVINCIAS_VALIDAS,
  type Borrador,
} from "@/lib/viaje-rapido";
import { ClienteSelectorRapido, CrearClientePorCuit, nombreDeCliente, type ClienteMin } from "@/components/admin/viaje-rapido-cliente";
import { digitosCuit } from "@/lib/cuit";
import { Panel } from "@/components/ui/panel";
import { ActionButton, ActionLink } from "@/components/ui/action";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";

type EmpleadoOpt = { id: string; nombre: string; apellido: string | null; activo: boolean; vehiculoId: string | null };
type VehiculoOpt = { id: string; patente: string; marca: string; modelo: string; tipo: string; activo: boolean };
type BorradorUI = Borrador & { _k: number; vehiculoAuto?: boolean };
type Creado = { id: string; cliente: string; destino: string; fecha: string | null; linkChofer: string | null };
type Campo = "cliente" | "origen" | "destino" | "fecha" | "precio" | "chofer" | "vehiculo" | "carga";

// ─── Web Speech API (no está en todos los navegadores ni en los tipos de TS) ──

type ResultadoVoz = { isFinal: boolean; 0: { transcript: string } };
type Reconocedor = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ResultadoVoz> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type CtorReconocedor = new () => Reconocedor;

function ctorVoz(): CtorReconocedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: CtorReconocedor; webkitSpeechRecognition?: CtorReconocedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
const sinSuscripcion = () => () => {};

// ─── Formatos ────────────────────────────────────────────────────────────────

const pesos = (n: number) => `$${n.toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
function fechaCorta(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dia = DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${dia} ${d}/${m}`;
}
function sumarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const parsePesos = (s: string) => {
  const n = parseFloat(s.replace(/[^\d,]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

let siguienteK = 1;

export default function ViajeRapido({ empleados, vehiculos }: { empleados: EmpleadoOpt[]; vehiculos: VehiculoOpt[] }) {
  const [fase, setFase] = useState<"entrada" | "confirmar" | "listo">("entrada");
  const [texto, setTexto] = useState("");
  const [parcial, setParcial] = useState("");
  const [escuchando, setEscuchando] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [fuente, setFuente] = useState<"ia" | "heuristica" | null>(null);
  const [borradores, setBorradores] = useState<BorradorUI[]>([]);
  const [abierto, setAbierto] = useState<{ k: number; campo: Campo } | null>(null);
  const [creados, setCreados] = useState<Creado[]>([]);
  const reconocedor = useRef<Reconocedor | null>(null);
  const dictado = useRef("");

  const soportaVoz = useSyncExternalStore(sinSuscripcion, () => !!ctorVoz(), () => false);

  async function interpretar(t: string) {
    const limpio = t.trim();
    if (!limpio) return;
    setCargando(true);
    setError("");
    try {
      const res = await fetch("/api/viajes/rapido/interpretar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: limpio }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo interpretar");
      setBorradores(
        (data.borradores as Borrador[]).map((b) => ({
          ...b,
          _k: siguienteK++,
          // El server puso el vehículo habitual del chofer: si cambia el chofer, cambia con él.
          vehiculoAuto: !!b.vehiculoId && empleados.find((e) => e.id === b.empleadoId)?.vehiculoId === b.vehiculoId,
        }))
      );
      setFuente(data.fuente);
      setAviso(data.aviso);
      setAbierto(null);
      setFase("confirmar");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo interpretar");
    } finally {
      setCargando(false);
    }
  }

  function dictar() {
    if (escuchando) {
      reconocedor.current?.stop();
      return;
    }
    const Ctor = ctorVoz();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "es-AR";
    r.interimResults = true;
    r.continuous = false;
    dictado.current = texto.trim();
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) dictado.current = `${dictado.current} ${res[0].transcript}`.trim();
        else interim += res[0].transcript;
      }
      setTexto(dictado.current);
      setParcial(interim);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") setError("Sin permiso para usar el micrófono.");
      else if (e.error !== "no-speech" && e.error !== "aborted") setError("No se pudo escuchar. Probá de nuevo o escribilo.");
    };
    r.onend = () => {
      setEscuchando(false);
      setParcial("");
      reconocedor.current = null;
      // Al terminar de hablar, interpreta solo: un toque menos.
      if (dictado.current) void interpretar(dictado.current);
    };
    reconocedor.current = r;
    setError("");
    setEscuchando(true);
    r.start();
  }

  function actualizar(k: number, patch: Partial<BorradorUI>) {
    const actual = borradores.find((b) => b._k === k);
    if (!actual) return;
    const b = { ...actual, ...patch };
    setBorradores((prev) => prev.map((x) => (x._k === k ? { ...x, ...patch } : x)));
    // Si cambió la ruta o la carga y el precio no lo dijo el usuario, re-sugerir tarifa.
    const tocaRuta = ["origen", "destino", "origenLocalidad", "destinoLocalidad", "tipoContenedor", "tipoCarga", "fecha"].some((c) => c in patch);
    if (tocaRuta && b.precioFuente !== "texto" && b.origen && b.destino) void sugerirTarifa(b);
  }

  /** Cliente recién creado (o encontrado) por CUIT: se asigna a todos los borradores con ese CUIT sin cliente. */
  function asignarClientePorCuit(cuit: string, c: ClienteMin) {
    setBorradores((prev) =>
      prev.map((x) => (x.clienteId || digitosCuit(x.cuit) !== cuit ? x : { ...x, ...patchCliente(x, c) }))
    );
  }

  async function sugerirTarifa(b: BorradorUI) {
    const qs = new URLSearchParams({
      origen: [b.origenLocalidad, b.origen].filter(Boolean).join(" "),
      destino: [b.destinoLocalidad, b.destino].filter(Boolean).join(" "),
    });
    if (b.tipoContenedor) qs.set("tipoContenedor", b.tipoContenedor);
    if (b.tipoCarga) qs.set("tipoCarga", b.tipoCarga);
    if (b.fecha) qs.set("fecha", b.fecha);
    const res = await fetch(`/api/tarifas/sugerida?${qs}`).catch(() => null);
    if (!res?.ok) return;
    const { tarifa } = (await res.json()) as { tarifa: { precio: number; precioConIva: boolean } | null };
    setBorradores((prev) =>
      prev.map((x) => {
        if (x._k !== b._k || x.precioFuente === "texto") return x;
        return tarifa
          ? { ...x, precio: tarifa.precio, precioConIva: tarifa.precioConIva, precioFuente: "tarifa" }
          : { ...x, precio: null, precioFuente: null };
      })
    );
  }

  async function crear() {
    setCreando(true);
    setError("");
    try {
      const res = await fetch("/api/viajes/rapido/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ borradores, texto }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudieron crear los viajes");
      setCreados(data.viajes);
      setFase("listo");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron crear los viajes");
    } finally {
      setCreando(false);
    }
  }

  function reiniciar() {
    setTexto("");
    setBorradores([]);
    setCreados([]);
    setAviso(null);
    setFuente(null);
    setError("");
    setFase("entrada");
  }

  // ─── Entrada ───────────────────────────────────────────────────────────────

  if (fase === "entrada") {
    return (
      <div className="space-y-4">
        {soportaVoz && (
          <div className="flex flex-col items-center gap-3 py-4">
            <button
              type="button"
              onClick={dictar}
              disabled={cargando}
              aria-pressed={escuchando}
              aria-label={escuchando ? "Dejar de escuchar" : "Dictar el viaje"}
              className={cn(
                "relative flex size-28 items-center justify-center rounded-full shadow-lg transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-oro/40 disabled:opacity-50",
                escuchando ? "scale-105 bg-red-500 text-white" : "bg-oro text-navy hover:bg-oro-light active:scale-95"
              )}
            >
              {escuchando && <span className="absolute inset-0 animate-ping rounded-full bg-red-400/40" aria-hidden />}
              <Mic className="relative size-12" aria-hidden />
            </button>
            <p className="text-sm text-acero" aria-live="polite">
              {escuchando ? parcial || "Te escucho…" : "Tocá y decí el viaje"}
            </p>
          </div>
        )}

        <Field
          label={soportaVoz ? "O pegá el mensaje" : "Pegá o escribí el mensaje"}
          hint='Ej: "3 Fc de Flete a Córdoba 1.400.000 cada viaje" o "Tres viajes a Río Segundo para el CUIT 23-35250140-9, un millón cuatrocientos más IVA, mañana, Torres".'
        >
          <Textarea
            rows={4}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="3 viajes a Córdoba 1.400.000 + IVA cada uno, mañana, Torres"
            maxLength={2000}
            className="text-base"
          />
        </Field>

        {error && <FormMessage>{error}</FormMessage>}

        <ActionButton
          variant="dark"
          size="md"
          className="h-12 w-full text-base"
          disabled={!texto.trim() || cargando || escuchando}
          onClick={() => interpretar(texto)}
        >
          {cargando ? <LoaderCircle className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
          {cargando ? "Interpretando…" : "Interpretar"}
        </ActionButton>
      </div>
    );
  }

  // ─── Listo ─────────────────────────────────────────────────────────────────

  if (fase === "listo") {
    return (
      <div className="space-y-4">
        <Panel className="border-green-200 bg-green-50">
          <p className="flex items-center gap-2 font-semibold text-green-800">
            <Check className="size-5" aria-hidden />
            {creados.length === 1 ? "Viaje creado" : `${creados.length} viajes creados`}
          </p>
        </Panel>
        <ul className="space-y-2">
          {creados.map((v, i) => (
            <li key={v.id}>
              <Panel className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Link href={`/admin/viajes/${v.id}`} className="min-w-0 text-sm hover:underline">
                  <span className="font-semibold text-navy">
                    #{i + 1} · {v.destino}
                  </span>
                  <span className="block truncate text-acero">
                    {v.cliente}
                    {v.fecha ? ` · ${fechaCorta(v.fecha.slice(0, 10))}` : ""}
                  </span>
                </Link>
                {v.linkChofer && (
                  <div className="flex shrink-0 gap-2">
                    <CopiarLink link={v.linkChofer} />
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`Viaje a ${v.destino}: ${v.linkChofer}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-navy/12 bg-white px-3 text-sm text-navy-light hover:bg-blanco"
                      aria-label="Mandar el link por WhatsApp"
                    >
                      <MessageCircle className="size-4" aria-hidden />
                    </a>
                  </div>
                )}
              </Panel>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <ActionButton variant="primary" size="md" className="h-12 flex-1 text-base" onClick={reiniciar}>
            Cargar otro
          </ActionButton>
          <ActionLink href="/admin/viajes" variant="secondary" size="md" className="h-12">
            Ver viajes
          </ActionLink>
        </div>
      </div>
    );
  }

  // ─── Confirmar ─────────────────────────────────────────────────────────────

  const total = borradores.reduce((s, b) => s + b.cantidad, 0);
  const incompletos = borradores.some((b) => camposFaltantes(b).length > 0);

  return (
    // En el celular la barra "Crear viaje" queda fija justo encima de la barra inferior del admin
    // (--admin-bottom-nav + área segura). pb-8 deja lugar al botón del micrófono, que sobresale 1.25rem.
    // El pb del contenido cubre el alto de esta barra (la de navegación ya la cubre el layout).
    <div className="space-y-4 pb-32 sm:pb-0">
      <div className="flex items-start justify-between gap-3">
        <button type="button" onClick={() => setFase("entrada")} className="inline-flex items-center gap-1 text-sm text-navy-light hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> Editar texto
        </button>
        {fuente && (
          <span className="text-xs text-acero">{fuente === "ia" ? "Interpretado con IA" : "Lector básico"}</span>
        )}
      </div>
      {aviso && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{aviso}</p>}
      <blockquote className="rounded-lg bg-blanco px-3 py-2 text-sm italic text-acero">«{texto}»</blockquote>

      {borradores.map((b) => (
        <TarjetaBorrador
          key={b._k}
          b={b}
          empleados={empleados}
          vehiculos={vehiculos}
          abierto={abierto?.k === b._k ? abierto.campo : null}
          onAbrir={(campo) => setAbierto(abierto?.k === b._k && abierto.campo === campo ? null : { k: b._k, campo })}
          onCambiar={(patch) => actualizar(b._k, patch)}
          onClienteCreado={(cuit, c) => asignarClientePorCuit(cuit, c)}
          onQuitar={borradores.length > 1 ? () => setBorradores((p) => p.filter((x) => x._k !== b._k)) : undefined}
        />
      ))}

      {error && <FormMessage>{error}</FormMessage>}

      <div className="fixed inset-x-0 bottom-[calc(var(--admin-bottom-nav)+env(safe-area-inset-bottom))] z-30 border-t border-navy/8 bg-white/95 px-4 pt-3 pb-8 backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0">
        <ActionButton
          variant="primary"
          size="md"
          className="h-12 w-full text-base"
          disabled={incompletos || creando || total === 0}
          onClick={crear}
        >
          {creando && <LoaderCircle className="animate-spin" aria-hidden />}
          {creando ? "Creando…" : incompletos ? "Completá lo marcado en rojo" : total === 1 ? "Crear viaje" : `Crear ${total} viajes`}
        </ActionButton>
      </div>
    </div>
  );
}

/** Asigna un cliente al borrador y saca el aviso de "CUIT no está en clientes". */
function patchCliente(b: Borrador, c: ClienteMin): Partial<BorradorUI> {
  return {
    clienteId: c.id,
    cliente: nombreDeCliente(c),
    cuit: c.cuit ? digitosCuit(c.cuit) : b.cuit,
    avisos: b.avisos.filter((a) => !/^El CUIT .* no está en clientes$/.test(a) && !a.startsWith("Cliente ambiguo")),
  };
}

// ─── Tarjeta de un borrador ──────────────────────────────────────────────────

function TarjetaBorrador({
  b,
  empleados,
  vehiculos,
  abierto,
  onAbrir,
  onCambiar,
  onQuitar,
  onClienteCreado,
}: {
  b: BorradorUI;
  empleados: EmpleadoOpt[];
  vehiculos: VehiculoOpt[];
  abierto: Campo | null;
  onAbrir: (c: Campo) => void;
  onCambiar: (patch: Partial<BorradorUI>) => void;
  onQuitar?: () => void;
  onClienteCreado: (cuit: string, c: ClienteMin) => void;
}) {
  const faltan = camposFaltantes(b);
  const chofer = empleados.find((e) => e.id === b.empleadoId);
  const vehiculo = vehiculos.find((v) => v.id === b.vehiculoId);
  const lugar = (prov: string | null, loc: string | null) => (loc && prov ? `${loc} (${prov})` : loc || prov);

  const chips: { campo: Campo; label: string; valor: string | null; estado: "ok" | "falta" | "sugerido"; extra?: string }[] = [
    { campo: "cliente", label: "Cliente", valor: b.cliente, estado: faltan.includes("cliente") ? "falta" : b.clienteId ? "ok" : "sugerido", extra: b.cliente && !b.clienteId ? "sin ficha" : undefined },
    { campo: "origen", label: "Origen", valor: lugar(b.origen, b.origenLocalidad), estado: faltan.includes("origen") ? "falta" : "ok" },
    { campo: "destino", label: "Destino", valor: lugar(b.destino, b.destinoLocalidad), estado: faltan.includes("destino") ? "falta" : "ok" },
    { campo: "fecha", label: "Fecha", valor: b.fecha ? fechaCorta(b.fecha) : null, estado: b.fecha ? "ok" : "sugerido" },
    {
      campo: "precio",
      label: "Precio",
      valor: b.precio != null ? `${pesos(b.precio)} ${b.precioConIva ? "c/IVA" : "+IVA"}` : null,
      estado: b.precio != null ? "ok" : "sugerido",
      extra: b.precioFuente === "tarifa" ? "tarifa" : undefined,
    },
    { campo: "chofer", label: "Chofer", valor: chofer ? nombreEmpleado(chofer) : null, estado: chofer ? "ok" : "sugerido" },
    { campo: "vehiculo", label: "Vehículo", valor: vehiculo ? vehiculo.patente : null, estado: vehiculo ? "ok" : "sugerido", extra: b.vehiculoAuto ? "habitual" : undefined },
    {
      campo: "carga",
      label: "Carga",
      valor: [b.tipoCarga, b.tipoContenedor, b.contenedorNum].filter(Boolean).join(" · "),
      estado: "ok",
    },
  ];

  return (
    <Panel className={cn(faltan.length > 0 && "border-red-200")}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Cantidad de viajes">
          <button
            type="button"
            onClick={() => onCambiar({ cantidad: Math.max(1, b.cantidad - 1) })}
            disabled={b.cantidad <= 1}
            className="flex size-9 items-center justify-center rounded-lg border border-navy/12 text-navy disabled:opacity-30"
            aria-label="Uno menos"
          >
            <Minus className="size-4" aria-hidden />
          </button>
          <span className="min-w-14 text-center text-lg font-bold tabular-nums text-navy">×{b.cantidad}</span>
          <button
            type="button"
            onClick={() => onCambiar({ cantidad: Math.min(20, b.cantidad + 1), contenedorNum: null })}
            disabled={b.cantidad >= 20}
            className="flex size-9 items-center justify-center rounded-lg border border-navy/12 text-navy disabled:opacity-30"
            aria-label="Uno más"
          >
            <Plus className="size-4" aria-hidden />
          </button>
          <span className="ml-1 text-sm text-acero">{b.cantidad === 1 ? "viaje" : "viajes iguales"}</span>
        </div>
        {onQuitar && (
          <button type="button" onClick={onQuitar} className="rounded-lg p-2 text-acero hover:bg-red-50 hover:text-red-600" aria-label="Quitar">
            <Trash2 className="size-4" aria-hidden />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {chips.map((c) => (
          <button
            key={c.campo}
            type="button"
            onClick={() => onAbrir(c.campo)}
            aria-expanded={abierto === c.campo}
            className={cn(
              "flex min-h-11 max-w-full flex-col items-start rounded-xl border px-3 py-1.5 text-left transition-colors",
              c.estado === "falta" && "border-red-300 bg-red-50",
              c.estado === "sugerido" && "border-amber-200 bg-amber-50/60",
              c.estado === "ok" && "border-navy/10 bg-white hover:bg-blanco",
              abierto === c.campo && "ring-2 ring-oro/50"
            )}
          >
            <span className={cn("text-[10px] font-semibold uppercase tracking-wider", c.estado === "falta" ? "text-red-600" : "text-acero")}>
              {c.label}
              {c.extra && <span className="ml-1 font-normal normal-case tracking-normal text-acero/80">· {c.extra}</span>}
            </span>
            <span className={cn("max-w-full truncate text-sm", c.valor ? "font-medium text-navy" : "text-acero/70")}>
              {c.valor || (c.estado === "falta" ? "Falta" : "—")}
            </span>
          </button>
        ))}
      </div>

      {b.cuit && !b.clienteId && abierto !== "cliente" && (
        <CrearClientePorCuit
          key={b.cuit}
          cuit={b.cuit}
          nombreMensaje={b.cliente}
          onCreado={(c) => onClienteCreado(digitosCuit(b.cuit), c)}
        />
      )}

      {abierto && (
        <div className="mt-3 rounded-lg border border-navy/8 bg-blanco p-3">
          <Editor key={abierto} campo={abierto} b={b} empleados={empleados} vehiculos={vehiculos} onCambiar={onCambiar} />
        </div>
      )}

      {b.avisos.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-xs text-amber-800">
          {b.avisos.map((a, i) => (
            <li key={i}>· {a}</li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Editor({
  campo,
  b,
  empleados,
  vehiculos,
  onCambiar,
}: {
  campo: Campo;
  b: BorradorUI;
  empleados: EmpleadoOpt[];
  vehiculos: VehiculoOpt[];
  onCambiar: (patch: Partial<BorradorUI>) => void;
}) {
  const [precioStr, setPrecioStr] = useState(b.precio != null ? b.precio.toLocaleString("es-AR") : "");

  switch (campo) {
    case "cliente":
      return (
        <Field label="Cliente" hint={b.cliente && !b.clienteId ? `Se guarda como «${b.cliente}» sin ficha. Elegilo o crealo para vincularlo.` : undefined}>
          <ClienteSelectorRapido
            value={b.clienteId}
            clienteNombre={b.cliente ?? undefined}
            cuitSugerido={b.cuit}
            nombreSugerido={b.cliente}
            onChange={(c) => onCambiar(c ? patchCliente(b, c) : { clienteId: null, cliente: null })}
          />
        </Field>
      );
    case "origen":
    case "destino": {
      const esOrigen = campo === "origen";
      const prov = esOrigen ? b.origen : b.destino;
      const loc = esOrigen ? b.origenLocalidad : b.destinoLocalidad;
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Provincia" required>
            <Select
              value={prov ?? ""}
              onChange={(e) => onCambiar(esOrigen ? { origen: e.target.value || null } : { destino: e.target.value || null })}
              aria-invalid={!prov}
            >
              <option value="">Elegí provincia</option>
              {PROVINCIAS_VALIDAS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Localidad">
            <Input
              defaultValue={loc ?? ""}
              placeholder={esOrigen ? "Rosario" : "Río Segundo"}
              onBlur={(e) => {
                const v = e.target.value.trim() || null;
                if (v !== loc) onCambiar(esOrigen ? { origenLocalidad: v } : { destinoLocalidad: v });
              }}
            />
          </Field>
        </div>
      );
    }
    case "fecha": {
      const hoy = hoyArgentina();
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {[
              ["Hoy", hoy],
              ["Mañana", sumarDias(hoy, 1)],
              ["Pasado", sumarDias(hoy, 2)],
            ].map(([l, f]) => (
              <ActionButton key={l} variant={b.fecha === f ? "dark" : "secondary"} size="md" onClick={() => onCambiar({ fecha: f })}>
                {l}
              </ActionButton>
            ))}
            {b.fecha && (
              <ActionButton variant="ghost" size="md" onClick={() => onCambiar({ fecha: null })}>
                Sin fecha
              </ActionButton>
            )}
          </div>
          <Input type="date" value={b.fecha ?? ""} onChange={(e) => onCambiar({ fecha: e.target.value || null })} aria-label="Fecha del viaje" />
        </div>
      );
    }
    case "precio":
      return (
        <div className="space-y-2">
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-acero/70">$</span>
            <Input
              inputMode="decimal"
              value={precioStr}
              placeholder="1.400.000"
              className="pl-7 tabular-nums"
              aria-label="Precio por viaje"
              onChange={(e) => setPrecioStr(e.target.value)}
              onBlur={() => {
                const n = parsePesos(precioStr);
                setPrecioStr(n != null ? n.toLocaleString("es-AR") : "");
                if (n !== b.precio) onCambiar({ precio: n, precioFuente: n != null ? "texto" : null });
              }}
            />
          </div>
          <div className="flex gap-2" role="group" aria-label="IVA">
            <ActionButton variant={!b.precioConIva ? "dark" : "secondary"} size="md" className="flex-1" onClick={() => onCambiar({ precioConIva: false })}>
              + IVA
            </ActionButton>
            <ActionButton variant={b.precioConIva ? "dark" : "secondary"} size="md" className="flex-1" onClick={() => onCambiar({ precioConIva: true })}>
              IVA incluido
            </ActionButton>
          </div>
          <p className="text-xs text-acero">Precio por viaje.</p>
        </div>
      );
    case "chofer":
      return (
        <Field label="Chofer">
          <Select
            value={b.empleadoId ?? ""}
            onChange={(e) => {
              const id = e.target.value || null;
              const emp = empleados.find((x) => x.id === id);
              const patch: Partial<BorradorUI> = { empleadoId: id };
              // Vehículo habitual del chofer si no se eligió otro a mano.
              if (!b.vehiculoId || b.vehiculoAuto) {
                patch.vehiculoId = emp?.vehiculoId ?? null;
                patch.vehiculoAuto = !!emp?.vehiculoId;
              }
              onCambiar(patch);
            }}
          >
            <option value="">— Sin asignar —</option>
            {empleados
              .filter((e) => e.activo || e.id === b.empleadoId)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {nombreEmpleado(e)}
                </option>
              ))}
          </Select>
        </Field>
      );
    case "vehiculo":
      return (
        <Field label="Vehículo">
          <Select value={b.vehiculoId ?? ""} onChange={(e) => onCambiar({ vehiculoId: e.target.value || null, vehiculoAuto: false })}>
            <option value="">— Sin asignar —</option>
            {vehiculos
              .filter((v) => v.activo || v.id === b.vehiculoId)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {v.patente} · {v.tipo} {v.marca} {v.modelo}
                </option>
              ))}
          </Select>
        </Field>
      );
    case "carga":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tipo de carga" span="full">
            <Select value={b.tipoCarga} onChange={(e) => onCambiar({ tipoCarga: e.target.value })}>
              {TIPOS_CARGA.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tipo contenedor">
            <Input
              list="vr-tipos-contenedor"
              defaultValue={b.tipoContenedor ?? ""}
              placeholder="40HC"
              onBlur={(e) => {
                const v = e.target.value.trim().toUpperCase() || null;
                if (v !== b.tipoContenedor) onCambiar({ tipoContenedor: v });
              }}
            />
            <datalist id="vr-tipos-contenedor">
              {TIPOS_CONTENEDOR.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </Field>
          {b.cantidad === 1 && (
            <Field label="Nro. contenedor">
              <Input
                defaultValue={b.contenedorNum ?? ""}
                placeholder="MSKU1234567"
                onBlur={(e) => onCambiar({ contenedorNum: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") || null })}
              />
            </Field>
          )}
        </div>
      );
  }
}

function CopiarLink({ link }: { link: string }) {
  const [ok, setOk] = useState(false);
  return (
    <ActionButton
      variant="secondary"
      size="md"
      onClick={() => {
        navigator.clipboard?.writeText(link).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        });
      }}
    >
      {ok ? <Check className="text-green-600" aria-hidden /> : <Copy aria-hidden />}
      {ok ? "Copiado" : "Copiar link del chofer"}
    </ActionButton>
  );
}
