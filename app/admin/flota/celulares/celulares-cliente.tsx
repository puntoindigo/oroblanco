"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Battery, Check, Copy, MapPin, Pencil, QrCode, RefreshCw, Smartphone, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { ActionButton } from "@/components/ui/action";
import { Panel } from "@/components/ui/panel";
import { Pill, type PillTone } from "@/components/ui/pill";
import { haceCorto, type EstadoAlta } from "@/lib/dispositivos-estado";

export type Opcion = { id: string; label: string };
type OpcionChofer = Opcion & { vehiculoId: string | null };

export type FilaCelular = {
  id: string;
  nombre: string;
  estado: EstadoAlta;
  altaVence: string | null;
  vehiculoId: string | null;
  empleadoId: string | null;
  camion: string | null;
  chofer: string | null;
  plataforma: string | null;
  instalada: boolean;
  gpsPermiso: string;
  ultimaVez: string | null;
  mapa: string | null;
  bateria: number | null;
};

type Alta = { id: string; codigo: string; link: string; qr: string; vence: string };

const ESTADO: Record<EstadoAlta, { label: string; tone: PillTone }> = {
  pendiente: { label: "Esperando alta", tone: "warning" },
  vencido: { label: "Código vencido", tone: "danger" },
  activo: { label: "Activo", tone: "success" },
  baja: { label: "De baja", tone: "neutral" },
  sin_codigo: { label: "Sin alta", tone: "neutral" },
};

const GPS: Record<string, { label: string; tone: PillTone }> = {
  concedido: { label: "GPS sí", tone: "success" },
  denegado: { label: "GPS denegado", tone: "danger" },
  preguntar: { label: "GPS no", tone: "warning" },
  desconocido: { label: "GPS ?", tone: "neutral" },
};

const horaVence = (iso: string) =>
  new Date(iso).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

async function pedir(url: string, init: RequestInit): Promise<{ ok: true; j: Record<string, unknown> } | { ok: false; error: string }> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } }).catch(() => null);
  const j = ((await res?.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (!res?.ok) return { ok: false, error: typeof j.error === "string" ? j.error : "No se pudo: probá de nuevo." };
  return { ok: true, j };
}

/** Selección de camión y/o chofer (al elegir chofer completa su camión habitual). */
function Asignacion({
  camiones,
  choferes,
  vehiculoId,
  empleadoId,
  onChange,
}: {
  camiones: Opcion[];
  choferes: OpcionChofer[];
  vehiculoId: string;
  empleadoId: string;
  onChange: (v: { vehiculoId: string; empleadoId: string }) => void;
}) {
  return (
    <>
      <Field label="Camión">
        <Select value={vehiculoId} onChange={(e) => onChange({ vehiculoId: e.target.value, empleadoId })} aria-label="Camión">
          <option value="">— Sin camión —</option>
          {camiones.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Chofer">
        <Select
          value={empleadoId}
          onChange={(e) => {
            const ch = choferes.find((c) => c.id === e.target.value);
            onChange({ empleadoId: e.target.value, vehiculoId: vehiculoId || ch?.vehiculoId || "" });
          }}
          aria-label="Chofer"
        >
          <option value="">— Sin chofer —</option>
          {choferes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
}

/** QR grande + link corto del alta, para escanear con el celular nuevo. */
function MostrarAlta({ alta, titulo }: { alta: Alta; titulo: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="grid gap-3 text-center">
      <p className="text-sm text-navy">
        Con el celular <b>{titulo}</b>: abrí la cámara y escaneá este código.
      </p>
      <div
        className="mx-auto aspect-square w-full max-w-[18rem] [&_svg]:h-full [&_svg]:w-full"
        role="img"
        aria-label="Código QR de alta"
        dangerouslySetInnerHTML={{ __html: alta.qr }}
      />
      <div className="rounded-lg bg-blanco p-2">
        <p className="break-all font-mono text-sm text-navy" data-testid="link-alta">
          {alta.link}
        </p>
        <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-navy" data-testid="codigo-alta">
          {alta.codigo}
        </p>
      </div>
      <ActionButton
        variant="secondary"
        size="md"
        onClick={() =>
          navigator.clipboard?.writeText(alta.link).then(() => {
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1800);
          })
        }
      >
        {copiado ? <Check aria-hidden /> : <Copy aria-hidden />} {copiado ? "Copiado" : "Copiar link"}
      </ActionButton>
      <p className="text-xs text-acero">Sirve una sola vez y vence el {horaVence(alta.vence)}. No se puede volver a ver: si se cierra, generá otro.</p>
    </div>
  );
}

/** Botón "Dar de alta celular": elige camión/chofer y muestra el QR. */
export function DarDeAlta({ camiones, choferes }: { camiones: Opcion[]; choferes: OpcionChofer[] }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [sel, setSel] = useState({ vehiculoId: "", empleadoId: "" });
  const [nombre, setNombre] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [alta, setAlta] = useState<Alta | null>(null);

  function cerrar() {
    setAbierto(false);
    setAlta(null);
    setSel({ vehiculoId: "", empleadoId: "" });
    setNombre("");
    setError("");
    router.refresh();
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError("");
    const r = await pedir("/api/dispositivos", { method: "POST", body: JSON.stringify({ ...sel, nombre }) });
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    setAlta(r.j as unknown as Alta);
  }

  const titulo = [camiones.find((c) => c.id === sel.vehiculoId)?.label.split(" · ")[0], choferes.find((c) => c.id === sel.empleadoId)?.label]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <ActionButton size="md" onClick={() => setAbierto(true)}>
        <Smartphone aria-hidden /> Dar de alta celular
      </ActionButton>
      {abierto && (
        <Dialog open onOpenChange={(a) => !a && cerrar()}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Dar de alta celular</DialogTitle>
              {!alta && <DialogDescription>¿De qué camión o chofer es? Después escaneás el QR con el celular nuevo.</DialogDescription>}
            </DialogHeader>
            {alta ? (
              <>
                <MostrarAlta alta={alta} titulo={titulo} />
                <ActionButton size="md" variant="dark" onClick={cerrar}>
                  Listo
                </ActionButton>
              </>
            ) : (
              <form onSubmit={crear} className="grid gap-3">
                <Asignacion camiones={camiones} choferes={choferes} {...sel} onChange={setSel} />
                <Field label="Nombre (opcional)">
                  <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={titulo ? `Celular ${titulo}` : "Ej.: Samsung A15 del Scania"} />
                </Field>
                {error && <FormMessage>{error}</FormMessage>}
                <ActionButton type="submit" size="md" disabled={ocupado || (!sel.vehiculoId && !sel.empleadoId)}>
                  <QrCode aria-hidden /> {ocupado ? "Generando…" : "Generar QR de alta"}
                </ActionButton>
              </form>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function Acciones({ f, camiones, choferes }: { f: FilaCelular; camiones: Opcion[]; choferes: OpcionChofer[] }) {
  const router = useRouter();
  const [modo, setModo] = useState<null | "reasignar" | "codigo">(null);
  const [sel, setSel] = useState({ vehiculoId: f.vehiculoId ?? "", empleadoId: f.empleadoId ?? "" });
  const [alta, setAlta] = useState<Alta | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  function cerrar() {
    setModo(null);
    setAlta(null);
    setError("");
    router.refresh();
  }

  async function reasignar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    const r = await pedir(`/api/dispositivos/${f.id}`, { method: "PATCH", body: JSON.stringify(sel) });
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    cerrar();
  }

  async function nuevoCodigo() {
    if (f.estado === "activo" && !confirm(`Al usar el código nuevo, el celular actual (${f.nombre}) deja de funcionar. ¿Seguir?`)) return;
    setOcupado(true);
    setError("");
    const r = await pedir(`/api/dispositivos/${f.id}/codigo`, { method: "POST" });
    setOcupado(false);
    setModo("codigo");
    if (!r.ok) return setError(r.error);
    setAlta(r.j as unknown as Alta);
  }

  async function baja() {
    if (!confirm(`¿Dar de baja ${f.nombre}? Deja de mandar ubicación y hay que darlo de alta de nuevo.`)) return;
    setOcupado(true);
    const r = await pedir(`/api/dispositivos/${f.id}`, { method: "DELETE" });
    setOcupado(false);
    if (!r.ok) return alert(r.error);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap gap-1">
      <ActionButton variant="secondary" onClick={() => setModo("reasignar")} disabled={ocupado}>
        <Pencil aria-hidden /> Reasignar
      </ActionButton>
      <ActionButton variant={f.estado === "activo" ? "ghost" : "primary"} onClick={nuevoCodigo} disabled={ocupado}>
        <RefreshCw aria-hidden /> {f.estado === "activo" ? "Cambiar celular" : "Nuevo QR"}
      </ActionButton>
      <ActionButton variant="danger" onClick={baja} disabled={ocupado} aria-label={`Dar de baja ${f.nombre}`}>
        <Trash2 aria-hidden /> Baja
      </ActionButton>
      {modo && (
        <Dialog open onOpenChange={(a) => !a && cerrar()}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{modo === "reasignar" ? "Reasignar celular" : "Código de alta nuevo"}</DialogTitle>
              <DialogDescription>{f.nombre}</DialogDescription>
            </DialogHeader>
            {modo === "reasignar" ? (
              <form onSubmit={reasignar} className="grid gap-3">
                <Asignacion camiones={camiones} choferes={choferes} {...sel} onChange={setSel} />
                {error && <FormMessage>{error}</FormMessage>}
                <ActionButton type="submit" size="md" disabled={ocupado || (!sel.vehiculoId && !sel.empleadoId)}>
                  Guardar
                </ActionButton>
              </form>
            ) : alta ? (
              <>
                <MostrarAlta alta={alta} titulo={f.nombre} />
                <ActionButton size="md" variant="dark" onClick={cerrar}>
                  Listo
                </ActionButton>
              </>
            ) : (
              error && <FormMessage>{error}</FormMessage>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/** Listado de celulares: a quién está asignado, última señal, instalada, GPS y batería. */
export function CelularesLista({
  filas,
  camiones,
  choferes,
  ahora,
}: {
  filas: FilaCelular[];
  camiones: Opcion[];
  choferes: OpcionChofer[];
  ahora: number;
}) {
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {filas.map((f) => {
        const ult = f.ultimaVez ? new Date(f.ultimaVez) : null;
        const viejo = !ult || ahora - ult.getTime() > 2 * 3600_000;
        const gps = GPS[f.gpsPermiso] ?? GPS.desconocido;
        return (
          <li key={f.id}>
            <Panel className="flex h-full flex-col gap-2" data-testid="celular">
              <div className="flex items-start gap-2">
                <Smartphone className="mt-0.5 size-5 shrink-0 text-acero" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-navy">{f.nombre}</p>
                  <p className="truncate text-sm text-navy-light">
                    {[f.camion, f.chofer].filter(Boolean).join(" · ") || "Sin asignar"}
                  </p>
                </div>
                <Pill tone={ESTADO[f.estado].tone}>{ESTADO[f.estado].label}</Pill>
              </div>
              {f.estado === "pendiente" && f.altaVence && <p className="text-xs text-acero">El código vence el {horaVence(f.altaVence)}.</p>}
              {f.estado === "activo" && (
                <>
                  <p className={`flex items-center gap-1.5 text-sm ${viejo ? "text-red-600" : "text-navy"}`}>
                    <MapPin className="size-4 shrink-0" aria-hidden />
                    {f.mapa && ult ? (
                      <a href={f.mapa} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                        Última señal {haceCorto(ult, ahora)}
                      </a>
                    ) : (
                      <>Sin señal todavía</>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    <Pill tone={f.instalada ? "success" : "warning"}>{f.instalada ? "Instalada" : "Sin instalar"}</Pill>
                    <Pill tone={gps.tone}>{gps.label}</Pill>
                    {f.bateria != null && (
                      <Pill tone={f.bateria < 20 ? "danger" : "neutral"}>
                        <Battery className="size-3" aria-hidden /> {f.bateria}%
                      </Pill>
                    )}
                    {f.plataforma && <Pill>{f.plataforma === "ios" ? "iPhone" : f.plataforma === "android" ? "Android" : "Otro"}</Pill>}
                  </div>
                </>
              )}
              <div className="mt-auto pt-1">
                <Acciones f={f} camiones={camiones} choferes={choferes} />
              </div>
            </Panel>
          </li>
        );
      })}
    </ul>
  );
}
