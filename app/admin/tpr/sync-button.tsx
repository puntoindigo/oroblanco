"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function SyncButton() {
  const router = useRouter();
  const [cargando, setCargando] = useState(false);
  const [msg, setMsg] = useState("");

  async function sync() {
    setCargando(true);
    setMsg("");
    try {
      const res = await fetch("/api/tpr/buques/sync", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      setMsg(`${data.sincronizadas} escalas actualizadas`);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Error al sincronizar");
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      {msg && <span className="text-xs text-[#4A5568]">{msg}</span>}
      <button
        onClick={sync}
        disabled={cargando}
        className="text-xs bg-[#C9A84C] text-[#0F1A2E] font-semibold px-4 py-2 rounded hover:bg-[#E8C96A] transition-colors disabled:opacity-60"
      >
        {cargando ? "Sincronizando…" : "Sincronizar ahora"}
      </button>
    </div>
  );
}
