"use client";

import { useState } from "react";
import { UserPlus, Users } from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ActionButton } from "@/components/ui/action";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { Copiable } from "@/components/ui/copiable";

type AdminUser = { id: string; email: string; addedBy: string | null; createdAt: Date };

export default function UsuariosClient({
  dbUsers,
  currentEmail,
}: {
  dbUsers: AdminUser[];
  currentEmail: string;
}) {
  const [users, setUsers] = useState(dbUsers);
  const [newEmail, setNewEmail] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [agregado, setAgregado] = useState<string | null>(null);
  // No se manda ningún mail: el acceso se avisa a mano con este link.
  const link = typeof window !== "undefined" ? `${window.location.origin}/admin` : "/admin";

  async function addUser() {
    const email = newEmail.trim().toLowerCase();
    if (!email || !email.includes("@")) return;
    setAdding(true);
    setError("");
    try {
      const res = await fetch("/api/admin/usuarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as { user?: AdminUser; error?: string };
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      setUsers((prev) => [...prev, data.user!]);
      setNewEmail("");
      setAgregado(email);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al agregar");
    } finally {
      setAdding(false);
    }
  }

  async function removeUser(id: string, email: string) {
    if (email === currentEmail) {
      alert("No podés quitarte a vos mismo.");
      return;
    }
    if (!confirm(`¿Quitar acceso a ${email}?`)) return;
    await fetch(`/api/admin/usuarios/${id}`, { method: "DELETE" });
    setUsers((prev) => prev.filter((u) => u.id !== id));
  }

  return (
    <div className="max-w-2xl space-y-5">
      {/* DB users */}
      <Panel padded={false}>
        <PanelHeader title="Usuarios con acceso" className="mb-0 border-b border-navy/5 px-4 py-3 sm:px-5" />

        {users.length === 0 ? (
          <EmptyState compact icon={Users} title="Ninguno aún" description="Agregá una cuenta de Google abajo." />
        ) : (
          <ul className="divide-y divide-navy/5">
            {users.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-navy">{u.email}</p>
                  {u.addedBy && (
                    <p className="truncate text-xs text-acero">
                      Agregado por {u.addedBy} · {new Date(u.createdAt).toLocaleDateString("es-AR")}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {u.email === currentEmail && <Pill tone="oro">Vos</Pill>}
                  <ActionButton
                    variant="danger"
                    onClick={() => removeUser(u.id, u.email)}
                    disabled={u.email === currentEmail}
                  >
                    Quitar
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* Add user */}
      <Panel>
        <PanelHeader title="Agregar cuenta de Google" />
        <Field hint="El email tiene que ser una cuenta de Google (@gmail.com o Google Workspace). No se le manda ningún mail: avisale vos y pasale el link para entrar.">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Email de la cuenta de Google"
              aria-label="Email de la cuenta de Google"
              onKeyDown={(e) => e.key === "Enter" && addUser()}
            />
            <ActionButton size="md" onClick={addUser} disabled={adding || !newEmail.trim()}>
              <UserPlus aria-hidden />
              {adding ? "Agregando..." : "Agregar"}
            </ActionButton>
          </div>
        </Field>
        {error && <FormMessage className="mt-3">{error}</FormMessage>}
        {agregado && (
          <div className="mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900" role="status">
            <p>
              Listo: <strong>{agregado}</strong> ya puede entrar. No le llega ninguna invitación: pasale este link y que
              entre con esa cuenta de Google.
            </p>
            <Copiable etiqueta="Link" valor={link} className="mt-1 font-mono text-xs" />
          </div>
        )}
      </Panel>
    </div>
  );
}
