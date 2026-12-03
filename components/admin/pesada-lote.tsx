"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { achicarFoto } from "@/lib/imagen-cliente";

const CONCURRENCIA = 2;

type Item = {
  key: string;
  file: File;
  estado: "pendiente" | "procesando" | "ok" | "error";
  error?: string;
  pesadaId?: string;
  contenedor?: string | null;
  pesoBruto?: number | null;
  vinculo?: string | null;
  ocrOk?: boolean;
  duplicado?: boolean;
};

/** Carga en lote de tickets de pesada: cada foto pasa por OCR y se guarda "sin revisar". */
export default function PesadaLote({ files, viajeId, onCerrar }: { files: File[]; viajeId?: string; onCerrar: () => void }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(() =>
    files.map((file, i) => ({ key: `${i}-${file.name}-${file.size}`, file, estado: "pendiente" }))
  );
  const [corriendo, setCorriendo] = useState(false);
  const arrancado = useRef(false);

  const patch = (key: string, p: Partial<Item>) =>
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...p } : it)));

  async function procesar(it: Item) {
    patch(it.key, { estado: "procesando", error: undefined });
    try {
      const fd = new FormData();
      fd.append("foto", await achicarFoto(it.file), "pesada.jpg");
      fd.append("guardar", "1");
      if (viajeId) fd.append("viajeId", viajeId);
      const res = await fetch("/api/pesadas/ocr", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      patch(it.key, {
        estado: "ok",
        pesadaId: data.pesada?.id,
        contenedor: data.pesada?.contenedorNum,
        pesoBruto: data.pesada?.pesoBruto,
        vinculo: data.vinculo,
        ocrOk: data.ocrOk,
        duplicado: data.duplicado,
      });
    } catch (e) {
      patch(it.key, { estado: "error", error: e instanceof Error ? e.message : "Error" });
    }
  }

  async function correr(cola: Item[]) {
    setCorriendo(true);
    const pendientes = [...cola];
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCIA, pendientes.length) }, async () => {
        for (let it = pendientes.shift(); it; it = pendientes.shift()) await procesar(it);
      })
    );
    setCorriendo(false);
    router.refresh();
  }

  useEffect(() => {
    if (arrancado.current) return;
    arrancado.current = true;
    queueMicrotask(() => void correr(items));
    // Arranca una sola vez con los archivos elegidos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hechos = items.filter((i) => i.estado === "ok").length;
  const errores = items.filter((i) => i.estado === "error");
  const total = items.length;

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <p className="font-semibold text-sm text-[#0F1A2E]">
            Carga en lote · {hechos}/{total} guardados{errores.length > 0 && ` · ${errores.length} con error`}
          </p>
          <p className="text-xs text-[#4A5568] mt-0.5">
            Quedan como “sin revisar”. Se vinculan solos al viaje por contenedor o por patente y fecha.
          </p>
        </div>
        <div className="flex gap-2">
          {!corriendo && errores.length > 0 && (
            <button
              onClick={() => correr(errores)}
              className="text-xs bg-[#1E3A5F] text-white font-semibold px-3 py-2 rounded hover:bg-[#0F1A2E] transition-colors"
            >
              Reintentar {errores.length}
            </button>
          )}
          {!corriendo && (
            <Link
              href="/admin/pesadas?revisado=false"
              className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-3 py-2 rounded hover:bg-[#E8C96A] transition-colors"
            >
              Revisar cargados →
            </Link>
          )}
          {!corriendo && (
            <button onClick={onCerrar} className="text-xs border border-gray-200 text-[#4A5568] px-3 py-2 rounded hover:bg-gray-50">
              Cargar más
            </button>
          )}
        </div>
      </div>

      <div className="h-1.5 bg-gray-100 rounded mb-4 overflow-hidden">
        <div className="h-full bg-[#C9A84C] transition-all" style={{ width: `${(100 * (hechos + errores.length)) / total}%` }} />
      </div>

      <ul className="divide-y divide-gray-50 text-sm">
        {items.map((it) => (
          <li key={it.key} className="py-2 flex items-center gap-3">
            <span className="w-24 shrink-0 text-xs">
              {it.estado === "pendiente" && <span className="text-gray-400">En cola</span>}
              {it.estado === "procesando" && <span className="text-blue-700">Leyendo…</span>}
              {it.estado === "ok" && <span className="text-green-700">✓ Guardado</span>}
              {it.estado === "error" && <span className="text-red-600">✗ Error</span>}
            </span>
            <span className="truncate text-[#4A5568] flex-1">{it.file.name}</span>
            {it.estado === "ok" && (
              <span className="text-xs text-[#0F1A2E] flex items-center gap-2 shrink-0">
                <span className="font-mono">{it.contenedor ?? "sin contenedor"}</span>
                {it.pesoBruto != null && <span>{it.pesoBruto.toLocaleString("es-AR")} kg</span>}
                {it.vinculo ? (
                  <span className="text-green-700">· viaje vinculado</span>
                ) : (
                  <span className="text-amber-700">· sin viaje</span>
                )}
                {!it.ocrOk && <span className="text-amber-700">· no se leyó</span>}
                {it.duplicado && <span className="text-amber-700">· nro. repetido</span>}
                {it.pesadaId && (
                  <Link href={`/admin/pesadas/${it.pesadaId}`} className="text-[#1E3A5F] hover:underline">
                    ver
                  </Link>
                )}
              </span>
            )}
            {it.estado === "error" && <span className="text-xs text-red-600 shrink-0">{it.error}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
