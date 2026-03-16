"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useUsers, useUpdateUser, useDeleteUser, useComissions, useCreateComissio, type UserRecord } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ShieldCheck, ShieldOff, Trash2, UserCircle, Plus, KeyRound, Ban, CheckCircle, ChevronDown, ChevronUp, FileUp, BookOpen } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function AdminPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const { data: users, isLoading } = useUsers();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const { success: toastSuccess, error: toastError } = useToast();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Redirect non-admins
  if (session && session.user.role !== "ADMIN") {
    router.replace("/");
    return null;
  }

  async function toggleRole(id: string, currentRole: string) {
    setError(null);
    try {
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
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error canviant estat";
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
    <div className="max-w-2xl space-y-24">
      <div>
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-page-title">Administració</h1>
          <div className="flex items-center gap-8">
            <Link
              href="/admin/parlament"
              className="flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-gray-900 border border-gray-300 hover:border-gray-500 rounded-lg px-3 py-2 transition-colors"
            >
              <BookOpen size={15} />
              Parlament
            </Link>
            <Link
              href="/admin/import"
              className="flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-gray-900 border border-gray-300 hover:border-gray-500 rounded-lg px-3 py-2 transition-colors"
            >
              <FileUp size={15} />
              Importar dades
            </Link>
          </div>
        </div>
        <p className="text-text-secondary text-[14px] mt-4">Gestió d&apos;usuaris del sistema</p>
      </div>

      {error && (
        <p className="text-[13px] text-red-500 p-12 bg-red-50 border border-red-100 rounded-card">{error}</p>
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
              const isAdmin = user.role === "ADMIN";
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
                        </p>
                        <p className="text-[12px] text-text-tertiary truncate">{user.email}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-6 shrink-0">
                      <span className={`text-[11px] font-semibold px-8 py-2 rounded-pill border ${
                        isAdmin ? "border-text-primary text-text-primary" : "border-border text-text-tertiary"
                      }`}>
                        {isAdmin ? "Admin" : "Assessor"}
                      </span>

                      {/* Expand/edit */}
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : user.id)}
                        className="p-6 text-text-tertiary hover:text-text-primary transition-colors"
                        title="Editar"
                      >
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </div>
                  </div>

                  {/* Expanded actions */}
                  {isExpanded && (
                    <div className="mt-12 pt-12 border-t border-border space-y-8">
                      <div className="flex flex-wrap gap-8">
                        {/* Toggle role */}
                        {!isMe && (
                          <button
                            onClick={() => toggleRole(user.id, user.role)}
                            disabled={updateUser.isPending}
                            className="flex items-center gap-6 text-[12px] px-10 py-6 rounded-small border border-border text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-colors"
                          >
                            {isAdmin ? <ShieldOff size={13} /> : <ShieldCheck size={13} />}
                            {isAdmin ? "Treure admin" : "Fer admin"}
                          </button>
                        )}

                        {/* Toggle active */}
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

                        {/* Delete */}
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

                      {/* Change password */}
                      <ChangePasswordForm userId={user.id} onSuccess={() => toastSuccess("Contrasenya actualitzada")} onError={toastError} />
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
    </div>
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
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "ASSESSOR" });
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
      setForm({ name: "", email: "", password: "", role: "ASSESSOR" });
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
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none">
              <option value="ASSESSOR">Assessor</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
        </div>
        <Button type="submit" size="sm" loading={loading}>Crear usuari</Button>
      </form>
    </Card>
  );
}

const PRESET_COLORS = [
  "#2563EB", "#D97706", "#16A34A", "#059669", "#DC2626",
  "#7C3AED", "#0891B2", "#EA580C", "#BE185D", "#1D4ED8",
  "#15803D", "#9333EA", "#B45309", "#374151", "#1E3A5F",
  "#C026D3", "#0D9488", "#65A30D", "#F59E0B", "#6366F1",
];

function ComissionsPanel({ onError }: { onError: (msg: string | null) => void }) {
  const { data: comissions, isLoading } = useComissions();
  const createComissio = useCreateComissio();
  const { success: toastSuccess } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [nom, setNom] = useState("");
  const [color, setColor] = useState(PRESET_COLORS[0]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    try {
      await createComissio.mutateAsync({ nom: nom.trim(), color });
      setNom("");
      setColor(PRESET_COLORS[0]);
      setShowForm(false);
      toastSuccess("Comissió creada correctament");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Error creant comissió");
    }
  }

  return (
    <div className="space-y-8">
      {isLoading ? (
        <div className="h-[40px] bg-surface border border-border rounded-card animate-pulse" />
      ) : (
        <div className="flex flex-wrap gap-8">
          {comissions?.map((c) => (
            <div key={c.id} className="flex items-center gap-6 px-10 py-4 rounded-pill border border-border text-[13px]">
              <div className="w-[8px] h-[8px] rounded-full shrink-0" style={{ backgroundColor: c.color }} />
              <span>{c.nom}</span>
              <span className="text-text-tertiary text-[11px]">{c._count.intervencions}</span>
            </div>
          ))}
        </div>
      )}

      {showForm ? (
        <Card>
          <form onSubmit={handleSubmit} className="space-y-12">
            <div>
              <label className="text-section-label uppercase text-text-tertiary block mb-4">Nom de la comissió</label>
              <input type="text" value={nom} onChange={(e) => setNom(e.target.value)} required
                className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary"
                placeholder="Nom de la comissió..." autoFocus />
            </div>
            <div>
              <label className="text-section-label uppercase text-text-tertiary block mb-8">Color</label>
              <div className="flex flex-wrap gap-6">
                {PRESET_COLORS.map((c) => (
                  <button key={c} type="button" onClick={() => setColor(c)}
                    className="w-[28px] h-[28px] rounded-full border-2 transition-transform hover:scale-110"
                    style={{ backgroundColor: c, borderColor: color === c ? "#000" : "transparent" }} />
                ))}
                <div className="flex items-center gap-6 ml-4">
                  <input type="color" value={color} onChange={(e) => setColor(e.target.value)}
                    className="w-[28px] h-[28px] rounded-full cursor-pointer border-0 bg-transparent" title="Color personalitzat" />
                  <span className="text-[11px] text-text-tertiary">{color}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-8">
              <Button type="submit" size="sm" loading={createComissio.isPending}>Crear comissió</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel·lar</Button>
            </div>
          </form>
        </Card>
      ) : (
        <button onClick={() => setShowForm(true)}
          className="flex items-center gap-6 text-[13px] text-text-secondary hover:text-text-primary transition-colors">
          <Plus size={14} /> Nova comissió
        </button>
      )}
    </div>
  );
}
