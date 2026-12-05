"use client";

// Cliente en el alta rápida: buscar, crear inline (CUIT + nombre) y "Crear cliente con CUIT …"
// cuando el mensaje trae un CUIT que no está en Clientes. La razón social sale del padrón de ARCA
// si hay certificado y el servicio responde; si no, queda editable con lo que dijo el mensaje.
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Plus, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { digitosCuit, formatearCuit, validarCuitDv } from "@/lib/cuit";
import { ActionButton } from "@/components/ui/action";
import { FormMessage, Input } from "@/components/ui/form";

export type ClienteMin = { id: string; nombre: string; empresa: string | null; cuit: string | null };
type Padron = { existente: ClienteMin | null; padron: { razonSocial: string; condicionIva: string | null } | null };

export const nombreDeCliente = (c: Pick<ClienteMin, "nombre" | "empresa">) => c.empresa?.trim() || c.nombre;

// Una consulta por CUIT por sesión de página (el padrón no cambia mientras se carga un viaje).
const cachePadron = new Map<string, Promise<Padron | null>>();
function buscarPadron(cuit: string): Promise<Padron | null> {
  let p = cachePadron.get(cuit);
  if (!p) {
    p = fetch(`/api/clientes/padron?cuit=${cuit}`)
      .then((r) => (r.ok ? (r.json() as Promise<Padron>) : null))
      .catch(() => null);
    cachePadron.set(cuit, p);
  }
  return p;
}

/** POST /api/clientes. Si ya existe uno con ese CUIT, devuelve ese. */
async function crearCliente(datos: { cuit: string | null; nombre: string; condicionIva?: string | null }): Promise<ClienteMin> {
  const res = await fetch("/api/clientes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(datos),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 409 && data.cliente) return data.cliente as ClienteMin;
  if (!res.ok) throw new Error(data.error ?? "No se pudo crear el cliente");
  if (datos.cuit) cachePadron.delete(datos.cuit);
  return data as ClienteMin;
}

/** Hook: nombre sugerido (ARCA o el del mensaje), editable, y alta en un toque. */
function useAltaPorCuit(cuit: string | null, nombreMensaje: string | null, onCreado: (c: ClienteMin) => void) {
  const [nombre, setNombre] = useState(nombreMensaje ?? "");
  const [tocado, setTocado] = useState(false);
  const [info, setInfo] = useState<{ cuit: string; datos: Padron | null } | null>(null);
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState("");

  const valido = cuit ? validarCuitDv(cuit) : null;
  const cuitOk = valido?.ok ? valido.cuit : null;
  const datos = info && info.cuit === cuitOk ? info.datos : null;
  const buscando = !!cuitOk && info?.cuit !== cuitOk;

  useEffect(() => {
    if (!cuitOk) return;
    let vivo = true;
    void buscarPadron(cuitOk).then((d) => vivo && setInfo({ cuit: cuitOk, datos: d }));
    return () => {
      vivo = false;
    };
  }, [cuitOk]);

  const razonArca = datos?.padron?.razonSocial ?? null;
  // Lo que trae ARCA manda sobre lo que dijo el mensaje, salvo que el usuario ya lo haya editado.
  const valor = tocado ? nombre : razonArca ?? nombre;

  async function crear() {
    if ((cuit && !cuitOk) || !valor.trim()) return;
    setCreando(true);
    setError("");
    try {
      const c = datos?.existente ?? (await crearCliente({ cuit: cuitOk, nombre: valor.trim(), condicionIva: datos?.padron?.condicionIva }));
      onCreado(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo crear el cliente");
    } finally {
      setCreando(false);
    }
  }

  return {
    valido,
    cuitOk,
    buscando,
    existente: datos?.existente ?? null,
    deArca: !!razonArca && !tocado,
    nombre: valor,
    setNombre: (v: string) => {
      setTocado(true);
      setNombre(v);
    },
    creando,
    error,
    crear,
  };
}

/** Oferta dentro de la tarjeta: el CUIT del mensaje no está en Clientes. */
export function CrearClientePorCuit({
  cuit,
  nombreMensaje,
  onCreado,
}: {
  cuit: string;
  nombreMensaje: string | null;
  onCreado: (c: ClienteMin) => void;
}) {
  const a = useAltaPorCuit(cuit, nombreMensaje, onCreado);

  if (a.valido && !a.valido.ok) {
    return (
      <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
        CUIT {formatearCuit(cuit)}: {a.valido.error.replace(/^El CUIT /, "")}. Revisalo en el texto o elegí el cliente.
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-2 rounded-lg border border-oro/40 bg-oro/5 p-3">
      {a.existente ? (
        <p className="text-xs text-acero">Ya existe: {nombreDeCliente(a.existente)}</p>
      ) : (
        <div className="relative">
          <Input
            value={a.nombre}
            onChange={(e) => a.setNombre(e.target.value)}
            placeholder={a.buscando ? "Buscando en ARCA…" : "Razón social"}
            aria-label="Razón social del cliente nuevo"
            className="pr-24"
          />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-acero">
            {a.buscando ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : a.deArca ? "según ARCA" : null}
          </span>
        </div>
      )}
      <ActionButton
        variant="dark"
        size="md"
        className="h-11 w-full"
        disabled={a.creando || (!a.existente && !a.nombre.trim())}
        onClick={a.crear}
      >
        {a.creando ? <LoaderCircle className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
        {a.existente ? `Usar cliente con CUIT ${formatearCuit(cuit)}` : `Crear cliente con CUIT ${formatearCuit(cuit)}`}
      </ActionButton>
      {a.error && <FormMessage>{a.error}</FormMessage>}
    </div>
  );
}

/** Buscador de clientes con "Nuevo cliente…" inline (CUIT + nombre), sin salir de la pantalla. */
export function ClienteSelectorRapido({
  value,
  clienteNombre,
  cuitSugerido,
  nombreSugerido,
  onChange,
}: {
  value: string | null;
  clienteNombre?: string;
  cuitSugerido?: string | null;
  nombreSugerido?: string | null;
  onChange: (c: ClienteMin | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ClienteMin[] | null>(null);
  const [nuevo, setNuevo] = useState(false);

  useEffect(() => {
    if (value || nuevo) return;
    let vivo = true;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/clientes?q=${encodeURIComponent(query.trim())}`).catch(() => null);
      const data = res?.ok ? ((await res.json()) as ClienteMin[]) : [];
      if (vivo) setResults(data.slice(0, 8));
    }, 200);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [query, value, nuevo]);

  if (value) {
    return (
      <div className="flex items-center gap-2">
        <span className="flex h-11 min-w-0 flex-1 items-center truncate rounded-lg border border-oro/40 bg-oro/10 px-3 text-sm font-medium text-navy">
          {clienteNombre ?? value}
        </span>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="h-11 rounded-lg px-3 text-xs text-acero transition-colors hover:bg-red-50 hover:text-red-600"
        >
          Cambiar
        </button>
      </div>
    );
  }

  if (nuevo) {
    const esCuit = digitosCuit(query).length === 11;
    return (
      <NuevoClienteInline
        cuitInicial={esCuit ? digitosCuit(query) : cuitSugerido ?? ""}
        nombreInicial={!esCuit && query.trim() ? query.trim() : nombreSugerido ?? ""}
        onCancelar={() => setNuevo(false)}
        onCreado={(c) => {
          setNuevo(false);
          onChange(c);
        }}
      />
    );
  }

  return (
    <div className="space-y-1">
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar por nombre o CUIT"
        aria-label="Buscar cliente"
        autoFocus
      />
      <ul className="max-h-64 overflow-auto rounded-lg border border-navy/10 bg-white">
        {results === null && <li className="px-3 py-2 text-xs text-acero">Buscando…</li>}
        {results?.length === 0 && <li className="px-3 py-2 text-xs text-acero">{query ? "Sin resultados" : "No hay clientes"}</li>}
        {results?.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onChange(c)}
              className="flex min-h-11 w-full flex-col justify-center border-b border-navy/5 px-3 py-1.5 text-left hover:bg-blanco"
            >
              <span className="text-sm font-medium text-navy">{nombreDeCliente(c)}</span>
              {(c.empresa || c.cuit) && (
                <span className="text-xs text-acero">{[c.empresa ? c.nombre : null, c.cuit ? formatearCuit(c.cuit) : null].filter(Boolean).join(" · ")}</span>
              )}
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => setNuevo(true)}
            className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm font-medium text-navy-light hover:bg-blue-50"
          >
            <Plus className="size-4" aria-hidden /> Nuevo cliente…
          </button>
        </li>
      </ul>
    </div>
  );
}

function NuevoClienteInline({
  cuitInicial,
  nombreInicial,
  onCancelar,
  onCreado,
}: {
  cuitInicial: string;
  nombreInicial: string;
  onCancelar: () => void;
  onCreado: (c: ClienteMin) => void;
}) {
  const [cuit, setCuit] = useState(cuitInicial ? formatearCuit(cuitInicial) : "");
  const completo = digitosCuit(cuit).length === 11;
  const a = useAltaPorCuit(completo ? digitosCuit(cuit) : null, nombreInicial, onCreado);
  const nombreRef = useRef<HTMLInputElement>(null);
  // Con CUIT ya cargado, el foco va al nombre (solo al abrir: no robarlo cuando aparece/desaparece "Ya existe").
  useEffect(() => {
    if (cuitInicial) nombreRef.current?.focus();
  }, [cuitInicial]);
  const errorCuit = completo && a.valido && !a.valido.ok ? a.valido.error : null;

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-acero">Nuevo cliente</p>
      <Input
        value={cuit}
        onChange={(e) => {
          setCuit(e.target.value);
          if (digitosCuit(e.target.value).length === 11) nombreRef.current?.focus();
        }}
        inputMode="numeric"
        placeholder="CUIT (opcional) 30-12345678-9"
        aria-label="CUIT"
        aria-invalid={!!errorCuit}
        autoFocus={!cuitInicial}
        className={cn("tabular-nums", errorCuit && "border-red-300")}
      />
      {errorCuit && <p className="text-xs text-red-600">{errorCuit}</p>}
      {a.existente ? (
        <p className="text-xs text-acero">Ya existe: {nombreDeCliente(a.existente)}</p>
      ) : (
        <div className="relative">
          <Input
            ref={nombreRef}
            value={a.nombre}
            onChange={(e) => a.setNombre(e.target.value)}
            placeholder={a.buscando ? "Buscando en ARCA…" : "Razón social"}
            aria-label="Razón social"
            className="pr-24"
          />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-acero">
            {a.buscando ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : a.deArca ? "según ARCA" : null}
          </span>
        </div>
      )}
      <div className="flex gap-2">
        <ActionButton variant="secondary" size="md" className="h-11" onClick={onCancelar}>
          Cancelar
        </ActionButton>
        <ActionButton
          variant="dark"
          size="md"
          className="h-11 flex-1"
          disabled={(!!digitosCuit(cuit) && !a.cuitOk) || a.creando || (!a.existente && !a.nombre.trim())}
          onClick={a.crear}
        >
          {a.creando && <LoaderCircle className="animate-spin" aria-hidden />}
          {a.existente ? "Usar este" : "Crear y usar"}
        </ActionButton>
      </div>
      {a.error && <FormMessage>{a.error}</FormMessage>}
    </div>
  );
}
