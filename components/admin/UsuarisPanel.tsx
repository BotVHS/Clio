"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useUsers, useUpdateUser, useDeleteUser } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ShieldCheck, ShieldOff, Trash2, UserCircle, KeyRound, Ban, CheckCircle, ChevronDown, ChevronUp, Plug } from "lucide-react";
import { JoventRolSection } from "./JoventRolSection";
import { ComissionsPanel } from "./ComissionsPanel";
import { DriveTraspasForm } from "./DriveTraspasForm";

export function UsuarisPanel() {
  const { data: session } = useSession();
  const { data: users, isLoading } = useUsers();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const { success: toastSuccess, error: toastError } = useToast();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [traspasId, setTraspasId] = useState<string | null>(null);

  async function toggleRole(id: string, currentRole: string) {
    setError(null);
    try {
      // Promote any non-admin to ADMIN; demote any admin to ASSESSOR.
      // COLLABORADOR users shown as "Fer admin" will become ADMIN,
      // and "Treure admin" always demotes to ASSESSOR (base staff level).
      const newRole = currentRole === "ADMIN" ? "ASSESSOR" : "ADMIN";
      await updateUser.mutateAsync({ id, data: { role: newRole } });
      toastSuccess(newRole === "ADMIN" ? "Usuari promocionat a Admin" : "Rol canviat a Assessor");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error canviant rol";
      setError(msg);
      toastError(msg);
    }
  }

  async function toggleActive(id: string, currentActive: boolean) {
    setError(null);
    try {
      await updateUser.mutateAsync({ id, data: { active: !currentActive } });
      toastSuccess(currentActive ? "Usuari bloquejat" : "Usuari activat");
      // En bloquejar-lo, el seu Drive queda orfe: s'ofereix traspassar-lo
      if (currentActive) { setTraspasId(id); setExpandedId(id); }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error canviant estat";
      setError(msg);
      toastError(msg);
    }
  }

  async function toggleMcpOnly(id: string, current: boolean) {
    setError(null);
    try {
      await updateUser.mutateAsync({ id, data: { mcpOnly: !current } });
      toastSuccess(current ? "Accés al panell restaurat" : "Usuari restringit a accés MCP");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error canviant l'accés";
      setError(msg);
      toastError(msg);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await deleteUser.mutateAsync(id);
      setConfirmDelete(null);
      toastSuccess("Usuari eliminat");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error eliminant usuari";
      setError(msg);
      toastError(msg);
    }
  }

  return (
    <>
      {error && (
        <p className="text-[13px] text-red-500 p-12 bg-red-50 border border-red-100 rounded-card mb-16">{error}</p>
      )}

      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">USUARIS</p>

        {isLoading ? (
          <div className="space-y-8">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-[64px] bg-surface border border-border rounded-card animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="space-y-8">
            {users?.map((user) => {
              const isMe = user.id === session?.user?.id;
              // MASTER (només visible per a altres MASTER): superconjunt d'admin, es gestiona des de /master
              const isMaster = user.role === "MASTER";
              const isAdmin = user.role === "ADMIN" || isMaster;
              const isExpanded = expandedId === user.id;

              return (
                <Card key={user.id} className={!user.active ? "opacity-60" : ""}>
                  <div className="flex items-center justify-between gap-12">
                    <div className="flex items-center gap-12 min-w-0">
                      <div className="w-[36px] h-[36px] rounded-full bg-background border border-border flex items-center justify-center shrink-0">
                        <UserCircle size={20} className={user.active ? "text-text-tertiary" : "text-red-400"} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-text-primary truncate">
                          {user.name}
                          {isMe && <span className="ml-8 text-[11px] text-text-tertiary font-normal">(tu)</span>}
                          {!user.active && <span className="ml-8 text-[11px] text-red-500 font-normal">Bloquejat</span>}
                          {user.mcpOnly && <span className="ml-8 text-[11px] text-brand font-normal">Només MCP</span>}
                        </p>
                        <p className="text-[12px] text-text-tertiary truncate">{user.email}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-6 shrink-0">
                      <span className={`text-[11px] font-semibold px-8 py-2 rounded-pill border ${
                        isAdmin ? "border-text-primary text-text-primary" : "border-border text-text-tertiary"
                      }`}>
                        {isMaster ? "Master" : isAdmin ? "Admin" : user.role === "COLLABORADOR" ? "Col·laborador" : "Assessor"}
                      </span>
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : user.id)}
                        className="p-6 text-text-tertiary hover:text-text-primary transition-colors"
                        title="Editar"
                      >
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-12 pt-12 border-t border-border space-y-8">
                      <div className="flex flex-wrap gap-8">
                        {!isMe && !isMaster && (
                          <button
                            onClick={() => toggleRole(user.id, user.role)}
                            disabled={updateUser.isPending}
                            className="flex items-center gap-6 text-[12px] px-10 py-6 rounded-small border border-border text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-colors"
                          >
                            {isAdmin ? <ShieldOff size={13} /> : <ShieldCheck size={13} />}
                            {isAdmin ? "Treure admin" : "Fer admin"}
                          </button>
                        )}
                        {!isMe && (
                          <button
                            onClick={() => toggleActive(user.id, user.active)}
                            disabled={updateUser.isPending}
                            className={`flex items-center gap-6 text-[12px] px-10 py-6 rounded-small border transition-colors ${
                              user.active
                                ? "border-border text-text-secondary hover:text-red-500 hover:border-red-300"
                                : "border-green-300 text-green-600 hover:border-green-400"
                            }`}
                          >
                            {user.active ? <Ban size={13} /> : <CheckCircle size={13} />}
                            {user.active ? "Bloquejar" : "Activar"}
                          </button>
                        )}
                        {!isMe && !isAdmin && (
                          <button
                            onClick={() => toggleMcpOnly(user.id, user.mcpOnly)}
                            disabled={updateUser.isPending}
                            title="Sense accés al panell normal — només pot connectar-hi via IA (MCP)"
                            className={`flex items-center gap-6 text-[12px] px-10 py-6 rounded-small border transition-colors ${
                              user.mcpOnly
                                ? "border-brand/40 text-brand hover:border-brand"
                                : "border-border text-text-secondary hover:text-brand hover:border-brand/40"
                            }`}
                          >
                            <Plug size={13} />
                            {user.mcpOnly ? "Restaurar accés al panell" : "Restringir a només MCP"}
                          </button>
                        )}
                        {!isMe && (
                          confirmDelete === user.id ? (
                            <div className="flex items-center gap-6">
                              <button
                                onClick={() => handleDelete(user.id)}
                                disabled={deleteUser.isPending}
                                className="text-[12px] text-red-500 font-medium hover:text-red-600 px-10 py-6 rounded-small border border-red-200"
                              >
                                Confirmar eliminació
                              </button>
                              <button
                                onClick={() => setConfirmDelete(null)}
                                className="text-[12px] text-text-tertiary px-10 py-6"
                              >
                                Cancel·lar
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmDelete(user.id)}
                              className="flex items-center gap-6 text-[12px] px-10 py-6 rounded-small border border-border text-text-secondary hover:text-red-500 hover:border-red-300 transition-colors"
                            >
                              <Trash2 size={13} /> Eliminar
                            </button>
                          )
                        )}
                      </div>
                      {traspasId === user.id && !user.active && (
                        <DriveTraspasForm fromUserId={user.id} fromName={user.name} onCancel={() => setTraspasId(null)} />
                      )}
                      <ChangePasswordForm userId={user.id} onSuccess={() => toastSuccess("Contrasenya actualitzada")} onError={toastError} />
                      <JoventRolSection user={user} onSuccess={() => toastSuccess("Rol Jovent actualitzat")} onError={toastError} />
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">CREAR USUARI</p>
        <NewUserForm onError={setError} onSuccess={() => toastSuccess("Usuari creat correctament")} />
      </section>

      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">COMISSIONS</p>
        <ComissionsPanel onError={setError} />
      </section>
    </>
  );
}

function ChangePasswordForm({ userId, onSuccess, onError }: { userId: string; onSuccess: () => void; onError: (msg: string) => void }) {
  const updateUser = useUpdateUser();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (password !== confirm) { setErr("Les contrasenyes no coincideixen"); return; }
    if (password.length < 6) { setErr("Mínim 6 caràcters"); return; }
    try {
      await updateUser.mutateAsync({ id: userId, data: { password } });
      setPassword("");
      setConfirm("");
      onSuccess();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Error canviant contrasenya";
      setErr(msg);
      onError(msg);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <p className="text-[11px] uppercase font-semibold text-text-tertiary flex items-center gap-4">
        <KeyRound size={11} /> Canviar contrasenya
      </p>
      <div className="grid grid-cols-2 gap-8">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Nova contrasenya"
          minLength={6}
          className="w-full px-8 py-6 bg-background border border-border rounded-small text-[12px] outline-none focus:border-text-primary"
        />
        <input
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Confirmar contrasenya"
          className="w-full px-8 py-6 bg-background border border-border rounded-small text-[12px] outline-none focus:border-text-primary"
        />
      </div>
      {err && <p className="text-[11px] text-red-500">{err}</p>}
      <Button type="submit" size="sm" variant="ghost" loading={updateUser.isPending} disabled={!password}>
        Actualitzar contrasenya
      </Button>
    </form>
  );
}

function NewUserForm({ onError, onSuccess }: { onError: (msg: string | null) => void; onSuccess: () => void }) {
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "COLLABORADOR", mcpOnly: false });
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error creant usuari");
      setForm({ name: "", email: "", password: "", role: "COLLABORADOR", mcpOnly: false });
      onSuccess();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Error creant usuari");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-12">
        <div className="grid grid-cols-2 gap-12">
          <div>
            <label className="text-section-label uppercase text-text-tertiary block mb-4">Nom</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required
              className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="Nom complet" />
          </div>
          <div>
            <label className="text-section-label uppercase text-text-tertiary block mb-4">Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required
              className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="email@exemple.com" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-12">
          <div>
            <label className="text-section-label uppercase text-text-tertiary block mb-4">Contrasenya</label>
            <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={6}
              className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="Mínim 6 caràcters" />
          </div>
          <div>
            <label className="text-section-label uppercase text-text-tertiary block mb-4">Rol</label>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, mcpOnly: e.target.value === "ADMIN" ? false : form.mcpOnly })}
              className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none">
              <option value="COLLABORADOR">Col·laborador</option>
              <option value="ASSESSOR">Assessor</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
        </div>
        {form.role !== "ADMIN" && (
          <label className="flex items-start gap-8 text-[12px] text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={form.mcpOnly}
              onChange={(e) => setForm({ ...form, mcpOnly: e.target.checked })}
              className="mt-2"
            />
            <span>
              <span className="font-medium text-text-primary">Només accés MCP</span> — sense panell normal,
              només podrà connectar-se a través d&apos;un client IA (Claude, ChatGPT...) amb la seva clau MCP.
            </span>
          </label>
        )}
        <Button type="submit" size="sm" loading={loading}>Crear usuari</Button>
      </form>
    </Card>
  );
}
