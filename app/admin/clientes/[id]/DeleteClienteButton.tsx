"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ActionButton } from "@/components/ui/action";

export default function DeleteClienteButton({ id, viajeCount }: { id: string; viajeCount: number }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  if (viajeCount > 0) return null;

  async function doDelete() {
    setLoading(true);
    const res = await fetch(`/api/clientes/${id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/admin/clientes");
      router.refresh();
    } else {
      setLoading(false);
      setConfirm(false);
    }
  }

  return (
    <>
      <ActionButton variant="danger" onClick={() => setConfirm(true)}>
        <Trash2 aria-hidden /> Eliminar cliente
      </ActionButton>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-navy/70" onClick={() => setConfirm(false)} />
          <div role="dialog" aria-modal="true" className="relative w-full max-w-xs rounded-xl bg-white p-6 text-center shadow-xl">
            <p className="mb-2 font-heading text-lg font-bold text-navy">¿Eliminar cliente?</p>
            <p className="mb-5 text-sm text-acero">Esta acción no se puede deshacer.</p>
            <div className="flex gap-2">
              <ActionButton variant="secondary" size="md" onClick={() => setConfirm(false)} className="flex-1">
                Cancelar
              </ActionButton>
              <ActionButton
                size="md"
                onClick={doDelete}
                disabled={loading}
                className="flex-1 bg-red-600 text-white hover:bg-red-700"
              >
                {loading ? "..." : "Eliminar"}
              </ActionButton>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
