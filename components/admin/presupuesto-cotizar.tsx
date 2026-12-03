"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Save, Sparkles, X } from "lucide-react";
import { ActionButton } from "@/components/ui/action";
import { CheckField, Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { TIPOS_CONTENEDOR } from "@/lib/constants";

type Sugerida = {
  id: string;
  precio: number;
  precioConIva: boolean;
  tipoContenedor: string | null;
  tipoCarga: string | null;
  origen: string;
  destino: string;
};

const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });

export default function PresupuestoCotizar(props: {
  id: string;
  abierto: boolean;
  precio: number | null;
  precioConIva: boolean;
  tipoContenedor: string | null;
  clienteTel: string | null;
  cuit: string | null;
  clienteVinculado: boolean;
  fecha: string;
  origen: string;
  destino: string;
  tipoCarga: string;
  sugerida: Sugerida | null;
}) {
  const router = useRouter();
  const [sugerida, setSugerida] = useState<Sugerida | null>(props.sugerida);
  const [precio, setPrecio] = useState(
    props.precio !== null ? String(props.precio) : props.sugerida ? String(props.sugerida.precio) : ""
  );
  const [conIva, setConIva] = useState(props.precio !== null ? props.precioConIva : props.sugerida?.precioConIva ?? false);
  const [contenedor, setContenedor] = useState(props.tipoContenedor ?? "");
  const [cuit, setCuit] = useState(props.cuit ?? "");
  const [tel, setTel] = useState(props.clienteTel ?? "");
  const [fecha, setFecha] = useState(props.fecha);
  const [motivo, setMotivo] = useState("");
  const [descartando, setDescartando] = useState(false);
  const [cargando, setCargando] = useState<null | "guardar" | "confirmar" | "descartar">(null);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  async function recalcularSugerida(nuevoContenedor: string) {
    const q = new URLSearchParams({
      origen: props.origen,
      destino: props.destino,
      tipoCarga: props.tipoCarga,
      tipoContenedor: nuevoContenedor,
      ...(fecha && { fecha }),
    });
    const res = await fetch(`/api/tarifas/sugerida?${q}`);
    if (!res.ok) return;
    const j = (await res.json()) as { tarifa: Sugerida | null };
    setSugerida(j.tarifa);
  }

  async function enviar(accion: "guardar" | "confirmar" | "descartar") {
    setMsg(null);
    setCargando(accion);
    try {
      const url =
        accion === "guardar"
          ? `/api/presupuestos/${props.id}`
          : `/api/presupuestos/${props.id}/${accion}`;
      const body =
        accion === "descartar"
          ? { motivo }
          : {
              precio,
              precioConIva: conIva,
              tipoContenedor: contenedor,
              ...(accion === "confirmar" && { cuit, clienteTel: tel, fecha }),
            };
      const res = await fetch(url, {
        method: accion === "guardar" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; clienteCreado?: boolean };
      if (!res.ok) {
        setMsg({ tone: "error", text: j.error ?? "No se pudo guardar" });
        return;
      }
      if (accion === "confirmar") {
        router.push(`/admin/viajes/${props.id}`);
        router.refresh();
        return;
      }
      if (accion === "descartar") {
        router.push("/admin/presupuestos");
        router.refresh();
        return;
      }
      setMsg({ tone: "success", text: "Cotización guardada. Podés abrir la vista imprimible para mandársela vos al cliente." });
      router.refresh();
    } finally {
      setCargando(null);
    }
  }

  if (!props.abierto) {
    return (
      <p className="text-sm text-acero">
        Precio: {props.precio !== null ? `${pesos(props.precio)} ${props.precioConIva ? "(IVA incluido)" : "+ IVA"}` : "—"}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {sugerida ? (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-oro/30 bg-oro/8 p-3 text-sm">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-semibold text-navy">
              <Sparkles className="size-4 text-oro" aria-hidden /> Sugerido: {pesos(sugerida.precio)}{" "}
              <span className="font-normal text-acero">{sugerida.precioConIva ? "IVA incluido" : "+ IVA"}</span>
            </p>
            <p className="mt-0.5 text-xs text-acero">
              Tarifa {sugerida.origen} → {sugerida.destino}
              {sugerida.tipoContenedor ? ` · ${sugerida.tipoContenedor}` : " · cualquier contenedor"}
              {sugerida.tipoCarga ? ` · ${sugerida.tipoCarga}` : ""}
            </p>
          </div>
          <ActionButton
            variant="secondary"
            onClick={() => {
              setPrecio(String(sugerida.precio));
              setConIva(sugerida.precioConIva);
            }}
          >
            Usar
          </ActionButton>
        </div>
      ) : (
        <FormMessage tone="info">No hay una tarifa vigente para este recorrido. Podés cargarla en el tarifario.</FormMessage>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Precio" required htmlFor="cot-precio">
          <Input
            id="cot-precio"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={precio}
            onChange={(e) => setPrecio(e.target.value)}
          />
        </Field>
        <Field label="Tipo de contenedor" htmlFor="cot-cont" hint="Cambia el precio sugerido">
          <Input
            id="cot-cont"
            list="cot-tipos-contenedor"
            maxLength={20}
            value={contenedor}
            onChange={(e) => setContenedor(e.target.value)}
            onBlur={() => recalcularSugerida(contenedor)}
            placeholder="40HC"
          />
          <datalist id="cot-tipos-contenedor">
            {TIPOS_CONTENEDOR.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Field>
        <div className="sm:col-span-2">
          <CheckField label="El precio incluye IVA" checked={conIva} onChange={(e) => setConIva(e.target.checked)} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 border-t border-navy/6 pt-4 sm:grid-cols-3">
        <Field label="CUIT" htmlFor="cot-cuit" hint={props.clienteVinculado ? "Cliente ya vinculado" : "Para vincular o crear el cliente"}>
          <Input id="cot-cuit" inputMode="numeric" maxLength={13} value={cuit} onChange={(e) => setCuit(e.target.value)} disabled={props.clienteVinculado} />
        </Field>
        <Field label="Teléfono" htmlFor="cot-tel">
          <Input id="cot-tel" type="tel" maxLength={25} value={tel} onChange={(e) => setTel(e.target.value)} />
        </Field>
        <Field label="Fecha del viaje" htmlFor="cot-fecha">
          <Input id="cot-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Field>
      </div>

      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}

      <div className="flex flex-col gap-2 border-t border-navy/6 pt-4 sm:flex-row sm:flex-wrap">
        <ActionButton size="md" variant="secondary" disabled={!!cargando || !precio} onClick={() => enviar("guardar")}>
          <Save aria-hidden /> {cargando === "guardar" ? "Guardando…" : "Guardar cotización"}
        </ActionButton>
        <ActionButton size="md" disabled={!!cargando || !precio} onClick={() => enviar("confirmar")}>
          <Check aria-hidden /> {cargando === "confirmar" ? "Confirmando…" : "Confirmar → viaje"}
        </ActionButton>
        <ActionButton size="md" variant="danger" disabled={!!cargando} onClick={() => setDescartando((v) => !v)} className="sm:ml-auto">
          <X aria-hidden /> Descartar
        </ActionButton>
      </div>

      {descartando && (
        <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/50 p-3">
          <Field label="Motivo del descarte" required htmlFor="cot-motivo">
            <Textarea
              id="cot-motivo"
              maxLength={500}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej: el cliente consiguió otro precio / sin disponibilidad / spam"
            />
          </Field>
          <ActionButton size="md" variant="dark" disabled={!!cargando || !motivo.trim()} onClick={() => enviar("descartar")}>
            {cargando === "descartar" ? "Descartando…" : "Confirmar descarte"}
          </ActionButton>
        </div>
      )}
    </div>
  );
}
