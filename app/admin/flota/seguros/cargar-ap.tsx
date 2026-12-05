"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldPlus } from "lucide-react";
import { ActionButton } from "@/components/ui/action";

type Chofer = { id: string; nombre: string; sinAP: boolean };

const campo = "h-10 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-base text-navy sm:h-9 sm:text-sm";

/**
 * Carga simple del seguro de Accidentes Personales: compañía, nº de póliza, vigencia y (opcional)
 * el pago. Con varios choferes se cargan todos juntos (una póliza AP suele cubrir a toda la nómina).
 * Desde la ficha del empleado se usa con un solo chofer.
 */
export default function CargarAP({
  choferes,
  label = "Cargar seguro AP",
  variant = "primary",
}: {
  choferes: Chofer[];
  label?: string;
  variant?: "primary" | "secondary";
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [elegidos, setElegidos] = useState<Set<string>>(
    () => new Set(choferes.length === 1 ? [choferes[0].id] : choferes.filter((c) => c.sinAP).map((c) => c.id))
  );
  const [v, setV] = useState({ emisor: "", numero: "", vencimiento: "", fecha: "", monto: "" });
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const set = (k: keyof typeof v, val: string) => setV((p) => ({ ...p, [k]: val }));

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setMsg(null);
    const res = await fetch("/api/seguros/ap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...v, empleadoIds: [...elegidos] }),
    }).catch(() => null);
    setOcupado(false);
    const j = await res?.json().catch(() => ({}));
    if (!res?.ok) {
      setMsg({ ok: false, texto: j?.error ?? "No se pudo guardar: probá de nuevo." });
      return;
    }
    setMsg({ ok: true, texto: `Listo: AP cargado a ${j.creados} chofer${j.creados === 1 ? "" : "es"}.` });
    setAbierto(false);
    router.refresh();
  }

  if (!abierto) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton variant={variant} onClick={() => setAbierto(true)}>
          <ShieldPlus aria-hidden /> {label}
        </ActionButton>
        {msg && <span className={msg.ok ? "text-xs text-green-700" : "text-xs text-red-700"}>{msg.texto}</span>}
      </div>
    );
  }

  return (
    <form onSubmit={guardar} className="w-full space-y-3 rounded-xl border border-navy/10 bg-blanco p-3 text-sm text-navy sm:p-4">
      <p className="font-semibold">Seguro de accidentes personales</p>
      {choferes.length > 1 && (
        <fieldset>
          <legend className="mb-1 text-xs text-acero">¿A quién cubre?</legend>
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {choferes.map((c) => (
              <label key={c.id} className="flex min-h-9 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={elegidos.has(c.id)}
                  onChange={(e) =>
                    setElegidos((s) => {
                      const n = new Set(s);
                      if (e.target.checked) n.add(c.id);
                      else n.delete(c.id);
                      return n;
                    })
                  }
                />
                <span>{c.nombre}</span>
                {c.sinAP && <span className="text-[11px] font-semibold text-red-700">sin AP</span>}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-xs text-acero">Compañía</span>
          <input className={campo} value={v.emisor} onChange={(e) => set("emisor", e.target.value)} autoComplete="off" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-acero">Nº de póliza</span>
          <input className={campo} value={v.numero} onChange={(e) => set("numero", e.target.value)} autoComplete="off" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-acero">Cubre hasta *</span>
          <input type="date" required className={campo} value={v.vencimiento} onChange={(e) => set("vencimiento", e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-acero">Último pago (fecha)</span>
          <input type="date" className={campo} value={v.fecha} onChange={(e) => set("fecha", e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-acero">Importe pagado</span>
          <input inputMode="decimal" placeholder="opcional" className={campo} value={v.monto} onChange={(e) => set("monto", e.target.value)} />
        </label>
      </div>
      <p className="text-xs text-acero">Si tenés la póliza o la nómina en PDF, también podés subirla en Documentos y se lee sola.</p>
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton type="submit" size="md" disabled={ocupado || elegidos.size === 0}>
          {ocupado ? "Guardando…" : "Guardar"}
        </ActionButton>
        <ActionButton variant="ghost" size="md" onClick={() => setAbierto(false)}>
          Cancelar
        </ActionButton>
        {msg && !msg.ok && <span className="text-xs text-red-700" role="alert">{msg.texto}</span>}
      </div>
    </form>
  );
}
