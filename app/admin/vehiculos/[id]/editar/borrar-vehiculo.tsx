"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ActionButton } from "@/components/ui/action";
import { Input } from "@/components/ui/form";

/** Borrar vehículo desde su ficha: pide escribir la patente para confirmar. */
export default function BorrarVehiculo({ id, patente, documentos }: { id: string; patente: string; documentos: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const coincide = texto.trim().toUpperCase().replace(/\s/g, "") === patente.toUpperCase();

  async function borrar() {
    setCargando(true);
    setError("");
    const res = await fetch(`/api/vehiculos/${id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/admin/vehiculos");
      router.refresh();
      return;
    }
    const data = await res.json().catch(() => ({}));
    setError(data.error ?? `No se pudo borrar (${res.status})`);
    setCargando(false);
  }

  function cerrar() {
    setAbierto(false);
    setTexto("");
    setError("");
  }

  return (
    <>
      <ActionButton variant="danger" onClick={() => setAbierto(true)}>
        <Trash2 aria-hidden /> Eliminar vehículo
      </ActionButton>
      {abierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-navy/70" onClick={cerrar} />
          <div role="dialog" aria-modal="true" aria-labelledby="borrar-veh-titulo" className="relative w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <p id="borrar-veh-titulo" className="mb-2 font-heading text-lg font-bold text-navy">¿Eliminar {patente}?</p>
            <p className="mb-4 text-sm text-acero">
              No se puede deshacer.
              {documentos > 0 && ` También se borran sus ${documentos} documento(s) (póliza, VTV…).`} Si tiene viajes o
              historial, no se borra: desactivalo desde el listado.
            </p>
            <label className="mb-1 block text-xs font-semibold text-acero" htmlFor="borrar-veh-patente">
              Escribí la patente para confirmar
            </label>
            <Input id="borrar-veh-patente" value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus className="mb-3 font-mono uppercase" placeholder={patente} />
            {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
            <div className="flex gap-2">
              <ActionButton variant="secondary" size="md" onClick={cerrar} className="flex-1">Cancelar</ActionButton>
              <ActionButton size="md" onClick={borrar} disabled={!coincide || cargando} className="flex-1 bg-red-600 text-white hover:bg-red-700 disabled:opacity-50">
                {cargando ? "Borrando…" : "Eliminar"}
              </ActionButton>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
