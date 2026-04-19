"use client";

import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useUsers, useUpdateUser, useDeleteUser, useComissions, useCreateComissio, useParlamentPersons, useCreateParlamentPerson, useDeleteParlamentPerson, type UserRecord } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ShieldCheck, ShieldOff, Trash2, UserCircle, Plus, KeyRound, Ban, CheckCircle, ChevronDown, ChevronUp, FileUp, BookOpen, RefreshCw, Users, Layers, ScanText, Search, BrainCircuit, Bell, LayoutDashboard, Eye, EyeOff, Newspaper, Rss, CheckCircle2, XCircle, Clock, ExternalLink, Pencil, X, MapPin, Globe } from "lucide-react";
import { TERRITORIS } from "@/lib/jovent-data";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertsPanel } from "@/components/ui/AlertsPanel";
import { ComarcaManager } from "@/components/admin/ComarcaManager";
import { CONTROLLABLE_MODULES } from "@/lib/modules";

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

  const [activeTab, setActiveTab] = useState<"usuaris" | "permisos" | "alertes" | "sistema" | "premsa" | "comarques">("usuaris");

  const tabs = [
    { id: "usuaris" as const, label: "Usuaris", icon: Users },
    { id: "permisos" as const, label: "Permisos", icon: LayoutDashboard },
    { id: "alertes" as const, label: "Alertes", icon: Bell },
    { id: "sistema" as const, label: "Sistema", icon: Layers },
    { id: "premsa" as const, label: "Premsa", icon: Newspaper },
    { id: "comarques" as const, label: "Comarques", icon: MapPin },
  ];

  return (
    <div className="max-w-2xl space-y-24">
      {/* Header */}
      <div>
        <h1 className="text-page-title">Administració</h1>
      </div>

      {/* Tab nav */}
      <div className="flex items-end gap-0 border-b border-border">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-6 px-16 py-10 text-[13px] font-medium transition-colors border-b-2 -mb-px ${
              activeTab === id
                ? "border-text-primary text-text-primary"
                : "border-transparent text-text-tertiary hover:text-text-secondary"
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p className="text-[13px] text-red-500 p-12 bg-red-50 border border-red-100 rounded-card">{error}</p>
      )}

      {/* ── Usuaris tab ─────────────────────────────────────────────── */}
      {activeTab === "usuaris" && (
        <>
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
                            {isAdmin ? "Admin" : user.role === "COLLABORADOR" ? "Col·laborador" : "Assessor"}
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
      )}

      {/* ── Permisos tab ────────────────────────────────────────────── */}
      {activeTab === "permisos" && (
        <PermisosPanel users={users ?? []} />
      )}

      {/* ── Alertes tab ─────────────────────────────────────────────── */}
      {activeTab === "alertes" && (
        <AlertsPanel users={(users ?? []).map((u) => ({ id: u.id, name: u.name, email: u.email }))} />
      )}

      {/* ── Sistema tab ─────────────────────────────────────────────── */}
      {activeTab === "sistema" && (
        <SistemaPanel />
      )}

      {/* ── Premsa tab ─────────────────────────────────────────────── */}
      {activeTab === "premsa" && (
        <PremsaAdminPanel />
      )}

      {/* ── Comarques tab ───────────────────────────────────────────── */}
      {activeTab === "comarques" && (
        <ComarcaManager />
      )}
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
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "COLLABORADOR" });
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
      setForm({ name: "", email: "", password: "", role: "COLLABORADOR" });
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
              <option value="COLLABORADOR">Col·laborador</option>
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

// ─── Sistema Panel ────────────────────────────────────────────────────────────

interface SyncResult {
  personId: string;
  fetched: number;
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  errorSamples?: Array<{ expedient: string; actuacio: string; message: string }>;
}

interface ReextractProgress {
  type: "start" | "progress" | "done";
  total: number;
  updated: number;
  skipped: number;
  errors: number;
}

function SistemaPanel() {
  const { success: toastSuccess, error: toastError } = useToast();

  // Sync state
  const [syncing, setSyncing] = useState(false);
  const [lastResults, setLastResults] = useState<SyncResult[] | null>(null);

  // Re-extract state
  const [reextracting, setReextracting] = useState(false);
  const [reextractProgress, setReextractProgress] = useState<ReextractProgress | null>(null);

  // Reindex state
  const [reindexing, setReindexing] = useState(false);
  const [reindexResult, setReindexResult] = useState<{ indexed: number; errors: number; total: number } | null>(null);

  // Embeddings state
  const [embeddingStats, setEmbeddingStats] = useState<{ total: number; withEmbedding: number; pending: number; provider: string; model: string } | null>(null);
  const [embeddingRunning, setEmbeddingRunning] = useState(false);
  const [embeddingProgress, setEmbeddingProgress] = useState<{ done: number; errors: number; skipped: number; total: number; currentPolitic?: string; status?: string } | null>(null);
  const [embeddingDone, setEmbeddingDone] = useState<{ done: number; skipped: number; errors: number; model: string } | null>(null);

  useEffect(() => { loadEmbeddingStats(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSync() {
    setSyncing(true);
    setLastResults(null);
    try {
      const res = await fetch("/api/parlament/sync", {
        method: "POST",
        signal: AbortSignal.timeout(300_000),
      });
      const data = await res.json();
      if (!res.ok && res.status !== 207) {
        throw new Error(data.error || `Error ${res.status}`);
      }
      setLastResults(Array.isArray(data) ? data : []);
      const total = (data as SyncResult[]).reduce(
        (acc, r) => ({
          created: acc.created + r.created,
          updated: acc.updated + r.updated,
          errors: acc.errors + r.errors,
        }),
        { created: 0, updated: 0, errors: 0 }
      );
      const parts = [];
      if (total.created > 0) parts.push(`${total.created} noves`);
      if (total.updated > 0) parts.push(`${total.updated} text extret`);
      if (total.errors > 0) {
        toastError(`${parts.join(", ")} · ${total.errors} errors`);
      } else {
        toastSuccess(`Sincronització completa: ${parts.join(", ") || "res de nou"}`);
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error de sincronització");
    } finally {
      setSyncing(false);
    }
  }

  async function handleReextract() {
    setReextracting(true);
    setReextractProgress(null);
    try {
      const res = await fetch("/api/parlament/reextract", { method: "POST" });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg: ReextractProgress = JSON.parse(line);
            setReextractProgress(msg);
            if (msg.type === "done") {
              toastSuccess(
                `Re-extracció completa: ${msg.updated} actualitzades, ${msg.skipped} sense text, ${msg.errors} errors`
              );
            }
          } catch {}
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error de re-extracció");
    } finally {
      setReextracting(false);
    }
  }

  async function handleReindex() {
    setReindexing(true);
    setReindexResult(null);
    try {
      const res = await fetch("/api/meilisearch/reindex", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      setReindexResult(data);
      toastSuccess(`Reindexació completa: ${data.indexed} documents indexats`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error reindexant");
    } finally {
      setReindexing(false);
    }
  }

  async function loadEmbeddingStats() {
    try {
      const res = await fetch("/api/embeddings/generate");
      if (res.ok) setEmbeddingStats(await res.json());
    } catch {}
  }

  async function handleGenerateEmbeddings() {
    setEmbeddingRunning(true);
    setEmbeddingProgress(null);
    setEmbeddingDone(null);
    try {
      const res = await fetch("/api/embeddings/generate", { method: "POST" });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === "progress") {
              setEmbeddingProgress({ done: msg.done, errors: msg.errors, skipped: msg.skipped, total: msg.total, currentPolitic: msg.currentPolitic, status: msg.status });
            } else if (msg.type === "done") {
              setEmbeddingDone({ done: msg.done, skipped: msg.skipped, errors: msg.errors, model: msg.model });
              setEmbeddingProgress(null);
              await loadEmbeddingStats();
              if (msg.errors > 0) {
                toastError(`Embeddings: ${msg.done} generats, ${msg.errors} errors`);
              } else {
                toastSuccess(`Embeddings generats: ${msg.done} intervencions (model: ${msg.model})`);
              }
            } else if (msg.type === "error") {
              throw new Error(msg.error);
            }
          } catch {}
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error generant embeddings");
    } finally {
      setEmbeddingRunning(false);
    }
  }

  const reextractPct =
    reextractProgress && reextractProgress.total > 0
      ? Math.round(
          ((reextractProgress.updated + reextractProgress.skipped + reextractProgress.errors) /
            reextractProgress.total) *
            100
        )
      : 0;

  return (
    <div className="space-y-24">
      {/* Persones parlament */}
      <ParlamentPersonsSection />

      {/* Parlament sync */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">PARLAMENT</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Recupera totes les intervencions de parlament.cat, desa els PDFs i extreu el text.
          S&apos;executa automàticament a les 00:01 i 12:01 cada dia.
        </p>
        <div className="flex items-center gap-12">
          <Button
            size="sm"
            onClick={handleSync}
            loading={syncing}
            disabled={syncing || reextracting}
          >
            <RefreshCw size={13} />
            {syncing ? "Sincronitzant..." : "Sincronitzar ara"}
          </Button>
          <Link
            href="/admin/parlament"
            className="text-[13px] text-text-tertiary hover:text-text-primary transition-colors flex items-center gap-6"
          >
            <BookOpen size={13} />
            Veure intervencions
          </Link>
        </div>

        {lastResults && (
          <div className="mt-16 space-y-8">
            {lastResults.map((r) => (
              <div key={r.personId} className="space-y-4">
                <div className="flex items-center gap-12 text-[12px] text-text-secondary">
                  <span className="font-medium text-text-primary w-[140px] truncate">{r.personId}</span>
                  <span className="text-text-tertiary">{r.fetched} consultades</span>
                  {r.created > 0 && <span className="text-green-600">+{r.created} noves</span>}
                  {r.updated > 0 && <span className="text-blue-600">+{r.updated} text</span>}
                  {r.skipped > 0 && <span className="text-text-tertiary">{r.skipped} ja existents</span>}
                  {r.errors > 0 && <span className="text-red-500">{r.errors} errors</span>}
                </div>
                {r.errorSamples && r.errorSamples.length > 0 && (
                  <div className="ml-[152px] space-y-2">
                    {r.errorSamples.map((e, i) => (
                      <p key={i} className="text-[11px] text-red-400 font-mono">
                        {e.expedient} / {e.actuacio}: {e.message}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Re-extract */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">RE-EXTRACCIÓ DE TEXTOS</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Torna a extreure el text dels PDFs desats en disc per a totes les intervencions,
          aplicant el filtratge per intervinent. Útil per actualitzar registres antics.
        </p>
        <Button
          size="sm"
          variant="secondary"
          onClick={handleReextract}
          loading={reextracting}
          disabled={reextracting || syncing}
        >
          <ScanText size={13} />
          {reextracting ? "Re-extraient..." : "Re-extreure textos"}
        </Button>

        {reextractProgress && (
          <div className="mt-12 space-y-8">
            {/* Progress bar */}
            <div className="w-full h-[4px] bg-border rounded-full overflow-hidden">
              <div
                className="h-full bg-text-primary transition-all duration-200"
                style={{ width: `${reextractPct}%` }}
              />
            </div>
            <div className="flex items-center gap-16 text-[12px] text-text-secondary">
              <span className="text-text-tertiary">
                {reextractProgress.updated + reextractProgress.skipped + reextractProgress.errors}
                {" / "}
                {reextractProgress.total}
              </span>
              {reextractProgress.updated > 0 && (
                <span className="text-green-600">{reextractProgress.updated} actualitzades</span>
              )}
              {reextractProgress.skipped > 0 && (
                <span className="text-text-tertiary">{reextractProgress.skipped} sense text</span>
              )}
              {reextractProgress.errors > 0 && (
                <span className="text-red-500">{reextractProgress.errors} errors</span>
              )}
              {reextractProgress.type === "done" && (
                <span className="text-text-primary font-medium">Completat</span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Meilisearch reindex */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">MEILISEARCH</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Reconstrueix l&apos;índex de cerca a partir de totes les intervencions de la base de dades.
        </p>
        <Button
          size="sm"
          variant="secondary"
          onClick={handleReindex}
          loading={reindexing}
          disabled={reindexing || syncing || reextracting}
        >
          <Search size={13} />
          {reindexing ? "Reindexant..." : "Reindexar Meilisearch"}
        </Button>
        {reindexResult && (
          <div className="mt-12 flex items-center gap-16 text-[12px] text-text-secondary">
            <span className="text-green-600">{reindexResult.indexed} indexats</span>
            <span className="text-text-tertiary">de {reindexResult.total}</span>
            {reindexResult.errors > 0 && <span className="text-red-500">{reindexResult.errors} errors</span>}
          </div>
        )}
      </section>

      {/* Embeddings */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">EMBEDDINGS</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Genera vectors d&apos;embedding per a totes les intervencions sense vectoritzar.
          Els embeddings permeten la cerca semàntica i l&apos;enviament de context rellevant a la IA.
        </p>

        {/* Estadístiques */}
        {embeddingStats && !embeddingRunning && !embeddingDone && (
          <div className="flex items-center gap-16 mb-12 text-[12px] text-text-secondary">
            <span className="text-text-tertiary">
              <span className="font-medium text-text-primary">{embeddingStats.withEmbedding}</span>
              {" / "}
              {embeddingStats.total} vectoritzades
            </span>
            {embeddingStats.pending > 0 && (
              <span className="text-amber-600 font-medium">{embeddingStats.pending} pendents</span>
            )}
            {embeddingStats.pending === 0 && (
              <span className="text-green-600 font-medium">Tot al dia</span>
            )}
            <span className="text-text-tertiary font-mono text-[11px]">
              {embeddingStats.provider} · {embeddingStats.model}
            </span>
          </div>
        )}

        <Button
          size="sm"
          variant="secondary"
          onClick={handleGenerateEmbeddings}
          loading={embeddingRunning}
          disabled={embeddingRunning || syncing || reextracting || reindexing}
        >
          <BrainCircuit size={13} />
          {embeddingRunning ? "Generant embeddings..." : "Generar embeddings"}
        </Button>

        {/* Progrés en temps real */}
        {(embeddingRunning || embeddingProgress) && embeddingProgress && (
          <div className="mt-12 space-y-8">
            {/* Barra de progrés */}
            <div className="w-full h-[6px] bg-border rounded-full overflow-hidden">
              <div
                className="h-full bg-brand transition-all duration-300"
                style={{
                  width: embeddingProgress.total > 0
                    ? `${Math.round(((embeddingProgress.done + embeddingProgress.errors + embeddingProgress.skipped) / embeddingProgress.total) * 100)}%`
                    : "0%",
                }}
              />
            </div>

            {/* Comptadors */}
            <div className="flex flex-wrap items-center gap-16 text-[12px] text-text-secondary">
              <span className="text-text-tertiary tabular-nums">
                {embeddingProgress.done + embeddingProgress.errors + embeddingProgress.skipped}
                {" / "}
                {embeddingProgress.total}
              </span>
              {embeddingProgress.done > 0 && (
                <span className="text-green-600">{embeddingProgress.done} generats</span>
              )}
              {embeddingProgress.skipped > 0 && (
                <span className="text-text-tertiary">{embeddingProgress.skipped} sense text</span>
              )}
              {embeddingProgress.errors > 0 && (
                <span className="text-red-500">{embeddingProgress.errors} errors</span>
              )}
            </div>

            {/* Intervenció actual */}
            {embeddingProgress.currentPolitic && (
              <p className="text-[11px] text-text-tertiary truncate font-mono">
                {embeddingProgress.status === "error" ? "✗" : embeddingProgress.status === "skipped" ? "—" : "→"}{" "}
                {embeddingProgress.currentPolitic}
              </p>
            )}
          </div>
        )}

        {/* Resultat final */}
        {embeddingDone && !embeddingRunning && (
          <div className="mt-12 space-y-6">
            <div className="w-full h-[6px] bg-border rounded-full overflow-hidden">
              <div className="h-full bg-green-500 w-full" />
            </div>
            <div className="flex flex-wrap items-center gap-16 text-[12px] text-text-secondary">
              <span className="text-green-600 font-medium">{embeddingDone.done} generats</span>
              {embeddingDone.skipped > 0 && (
                <span className="text-text-tertiary">{embeddingDone.skipped} sense text</span>
              )}
              {embeddingDone.errors > 0 && (
                <span className="text-red-500">{embeddingDone.errors} errors</span>
              )}
              <span className="text-text-tertiary font-mono text-[11px]">{embeddingDone.model}</span>
            </div>
          </div>
        )}
      </section>

      {/* Import */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">IMPORTACIÓ</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Importa intervencions des d&apos;un fitxer CSV o Excel.
        </p>
        <Link
          href="/admin/import"
          className="inline-flex items-center gap-6 text-[13px] font-medium px-12 py-8 rounded-card border border-border text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-colors"
        >
          <FileUp size={13} />
          Anar a importació
        </Link>
      </section>
    </div>
  );
}

// ─── Parlament Persons Section ────────────────────────────────────────────────

function ParlamentPersonsSection() {
  const { data: persons, isLoading } = useParlamentPersons();
  const createPerson = useCreateParlamentPerson();
  const deletePerson = useDeleteParlamentPerson();
  const { success: toastSuccess, error: toastError } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [nom, setNom] = useState("");
  const [codiPersona, setCodiPersona] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createPerson.mutateAsync({ nom: nom.trim(), codiPersona: codiPersona.trim() });
      setNom("");
      setCodiPersona("");
      setShowForm(false);
      toastSuccess("Persona afegida correctament");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error afegint persona");
    }
  }

  async function handleDelete(id: string) {
    try {
      await deletePerson.mutateAsync(id);
      setConfirmDelete(null);
      toastSuccess("Persona eliminada");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error eliminant persona");
    }
  }

  return (
    <section>
      <p className="text-section-label uppercase text-text-tertiary mb-4">PERSONES PARLAMENT</p>
      <p className="text-[13px] text-text-secondary mb-12">
        Persones seguides al Parlament de Catalunya per a la sincronització automàtica.
      </p>

      {isLoading ? (
        <div className="h-[40px] bg-surface border border-border rounded-card animate-pulse" />
      ) : (
        <div className="space-y-6 mb-12">
          {persons?.map((person) => (
            <div key={person.id} className="flex items-center justify-between gap-12 px-12 py-8 bg-surface border border-border rounded-card">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-text-primary truncate">{person.nom}</p>
                <p className="text-[11px] text-text-tertiary">ID: {person.codiPersona}</p>
              </div>
              <div>
                {confirmDelete === person.id ? (
                  <div className="flex items-center gap-6">
                    <button
                      onClick={() => handleDelete(person.id)}
                      disabled={deletePerson.isPending}
                      className="text-[12px] text-red-500 font-medium hover:text-red-600 px-8 py-4 rounded-small border border-red-200"
                    >
                      Confirmar
                    </button>
                    <button
                      onClick={() => setConfirmDelete(null)}
                      className="text-[12px] text-text-tertiary px-8 py-4"
                    >
                      Cancel·lar
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDelete(person.id)}
                    className="flex items-center gap-4 text-[12px] px-8 py-4 rounded-small border border-border text-text-secondary hover:text-red-500 hover:border-red-300 transition-colors"
                  >
                    <Trash2 size={12} /> Eliminar
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm ? (
        <Card>
          <form onSubmit={handleCreate} className="space-y-12">
            <div className="grid grid-cols-2 gap-12">
              <div>
                <label className="text-section-label uppercase text-text-tertiary block mb-4">Nom</label>
                <input
                  type="text"
                  value={nom}
                  onChange={(e) => setNom(e.target.value)}
                  required
                  placeholder="Nom complet de la persona"
                  className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-section-label uppercase text-text-tertiary block mb-4">ID Parlament (codiPersona)</label>
                <input
                  type="text"
                  value={codiPersona}
                  onChange={(e) => setCodiPersona(e.target.value)}
                  required
                  placeholder="p.ex. 2510"
                  className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary"
                />
              </div>
            </div>
            <div className="flex items-center gap-8">
              <Button type="submit" size="sm" loading={createPerson.isPending}>Afegir persona</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel·lar</Button>
            </div>
          </form>
        </Card>
      ) : (
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-6 text-[13px] text-text-secondary hover:text-text-primary transition-colors"
        >
          <Plus size={14} /> Nova persona
        </button>
      )}
    </section>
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

// ─── Permisos Panel ───────────────────────────────────────────────────────────

function PermisosPanel({ users }: { users: UserRecord[] }) {
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const nonAdminUsers = users.filter((u) => u.role !== "ADMIN");

  return (
    <div className="space-y-16">
      <p className="text-section-label uppercase text-text-tertiary">PERMISOS DE MÒDULS</p>
      <p className="text-[13px] text-text-secondary">
        Gestiona la visibilitat de cada mòdul per a cada usuari. Els administradors sempre tenen accés a tots els mòduls.
      </p>

      {nonAdminUsers.length === 0 ? (
        <p className="text-[13px] text-text-tertiary italic">No hi ha assessors registrats.</p>
      ) : (
        <div className="space-y-8">
          {nonAdminUsers.map((user) => (
            <Card key={user.id} className="overflow-visible">
              <button
                className="w-full flex items-center justify-between gap-12"
                onClick={() => setSelectedUserId(selectedUserId === user.id ? null : user.id)}
              >
                <div className="flex items-center gap-12 min-w-0">
                  <div className="w-[32px] h-[32px] rounded-full bg-background border border-border flex items-center justify-center shrink-0">
                    <UserCircle size={18} className="text-text-tertiary" />
                  </div>
                  <div className="min-w-0 text-left">
                    <p className="text-[13px] font-medium text-text-primary truncate">{user.name}</p>
                    <p className="text-[11px] text-text-tertiary truncate">{user.email}</p>
                  </div>
                </div>
                {selectedUserId === user.id ? <ChevronUp size={15} className="text-text-tertiary shrink-0" /> : <ChevronDown size={15} className="text-text-tertiary shrink-0" />}
              </button>

              {selectedUserId === user.id && (
                <div className="mt-12 pt-12 border-t border-border">
                  <ModuleToggleList userId={user.id} />
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function ModuleToggleList({ userId }: { userId: string }) {
  const [permissions, setPermissions] = useState<Record<string, boolean> | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const { success: toastSuccess, error: toastError } = useToast();

  useEffect(() => {
    setLoading(true);
    fetch(`/api/users/${userId}/modules`)
      .then((r) => r.json())
      .then((data) => setPermissions(data))
      .catch(() => toastError("Error carregant permisos"))
      .finally(() => setLoading(false));
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggle(moduleKey: string, currentVisible: boolean) {
    setSaving(moduleKey);
    try {
      const res = await fetch(`/api/users/${userId}/modules`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ module: moduleKey, visible: !currentVisible }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Error");
      }
      setPermissions((prev) => prev ? { ...prev, [moduleKey]: !currentVisible } : prev);
      toastSuccess(!currentVisible ? `Mòdul "${moduleKey}" activat` : `Mòdul "${moduleKey}" ocult`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error actualitzant permís");
    } finally {
      setSaving(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-8">
        {CONTROLLABLE_MODULES.map((m) => (
          <div key={m.key} className="h-[36px] bg-surface border border-border rounded-small animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {CONTROLLABLE_MODULES.map((mod) => {
        const visible = permissions?.[mod.key] ?? true;
        const isSaving = saving === mod.key;
        return (
          <div key={mod.key} className="flex items-center justify-between gap-12 py-6">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-text-primary">{mod.label}</p>
              <p className="text-[11px] text-text-tertiary">{mod.description}</p>
            </div>
            <button
              onClick={() => toggle(mod.key, visible)}
              disabled={isSaving}
              className={`flex items-center gap-6 text-[12px] px-10 py-6 rounded-small border transition-colors shrink-0 ${
                visible
                  ? "border-text-primary text-text-primary hover:bg-surface"
                  : "border-border text-text-tertiary hover:text-text-secondary"
              } ${isSaving ? "opacity-50 cursor-not-allowed" : ""}`}
              title={visible ? "Clic per ocultar" : "Clic per mostrar"}
            >
              {visible ? <Eye size={13} /> : <EyeOff size={13} />}
              {visible ? "Visible" : "Ocult"}
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ─── Jovent Rol Section ───────────────────────────────────────────────────────

const ROL_LABELS: Record<string, string> = {
  ASSESSOR_GENERAL: "Assessor General",
  CAP_TERRITORIAL:  "Cap Territorial",
};

function JoventRolSection({
  user,
  onSuccess,
  onError,
}: {
  user: UserRecord;
  onSuccess: () => void;
  onError: (msg: string) => void;
}) {
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === "ADMIN";
  const queryClient = useQueryClient();
  const hasRole = !!user.joventResponsable;
  const [editing, setEditing] = useState(false);
  const [rol, setRol] = useState(user.joventResponsable?.rol ?? "ASSESSOR_GENERAL");
  const [territori, setTerritori] = useState(user.joventResponsable?.territori ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [revoking, setRevoking] = useState(false);

  // Reset form when user data changes
  useEffect(() => {
    setRol(user.joventResponsable?.rol ?? "ASSESSOR_GENERAL");
    setTerritori(user.joventResponsable?.territori ?? "");
    setEditing(false);
    setConfirmRevoke(false);
  }, [user.joventResponsable?.rol, user.joventResponsable?.territori]);

  async function handleSave() {
    setSaving(true);
    try {
      // If already has role, delete first then re-create
      if (hasRole) {
        const del = await fetch(`/api/jovent/permisos?userId=${user.id}`, { method: "DELETE" });
        if (!del.ok && del.status !== 204) {
          const d = await del.json().catch(() => ({}));
          throw new Error(d.error || "Error revocant rol anterior");
        }
      }
      const res = await fetch("/api/jovent/permisos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          rol,
          territori: rol === "CAP_TERRITORIAL" ? territori || null : null,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Error assignant rol");
      }
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      setEditing(false);
      onSuccess();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Error desant rol Jovent");
    } finally {
      setSaving(false);
    }
  }

  async function handleRevoke() {
    setRevoking(true);
    try {
      const res = await fetch(`/api/jovent/permisos?userId=${user.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Error revocant rol");
      }
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      setConfirmRevoke(false);
      setEditing(false);
      onSuccess();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Error revocant rol Jovent");
    } finally {
      setRevoking(false);
    }
  }

  return (
    <div className="space-y-8 pt-4 border-t border-border">
      <p className="text-[11px] uppercase font-semibold text-text-tertiary flex items-center gap-4">
        <Globe size={11} /> Rol Jovent
      </p>

      {/* Current state badge */}
      {hasRole && !editing && (
        <div className="flex items-center gap-8 flex-wrap">
          <span
            className="inline-flex items-center gap-6 text-[12px] font-medium px-10 py-4 rounded-pill border"
            style={{ borderColor: "#0F4C81", color: "#0F4C81", background: "#e8f0f9" }}
          >
            {user.joventResponsable!.rol === "CAP_TERRITORIAL" ? (
              <MapPin size={11} />
            ) : (
              <Globe size={11} />
            )}
            {ROL_LABELS[user.joventResponsable!.rol] ?? user.joventResponsable!.rol}
            {user.joventResponsable!.territori && (
              <span className="opacity-70">· {TERRITORIS.find((t) => t.id === user.joventResponsable!.territori)?.nom ?? user.joventResponsable!.territori}</span>
            )}
          </span>
          <button
            onClick={() => setEditing(true)}
            className="text-[12px] text-text-tertiary hover:text-text-primary transition-colors underline underline-offset-2"
          >
            Canviar
          </button>
          {confirmRevoke ? (
            <div className="flex items-center gap-6">
              <button
                onClick={handleRevoke}
                disabled={revoking}
                className="text-[12px] text-red-500 font-medium px-8 py-3 border border-red-200 rounded-small hover:bg-red-50"
              >
                {revoking ? "Revocant…" : "Confirmar revocació"}
              </button>
              <button
                onClick={() => setConfirmRevoke(false)}
                className="text-[12px] text-text-tertiary px-6"
              >
                Cancel·lar
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmRevoke(true)}
              className="text-[12px] text-text-tertiary hover:text-red-500 transition-colors"
            >
              Revocar rol
            </button>
          )}
        </div>
      )}

      {/* No role + not editing */}
      {!hasRole && !editing && (
        <button
          onClick={() => setEditing(true)}
          className="flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary transition-colors"
        >
          <Plus size={12} /> Assignar rol Jovent
        </button>
      )}

      {/* Edit / assign form */}
      {editing && (
        <div className="space-y-10 p-10 rounded-card border border-border bg-surface">
          <div className="grid grid-cols-2 gap-8">
            <div>
              <label className="text-[10px] uppercase text-text-tertiary font-semibold block mb-4">Rol</label>
              <select
                value={rol}
                onChange={(e) => { setRol(e.target.value); setTerritori(""); }}
                className="w-full px-8 py-5 bg-background border border-border rounded-small text-[12px] outline-none focus:border-text-primary"
              >
                {isAdmin && <option value="ASSESSOR_GENERAL">Assessor General</option>}
                <option value="CAP_TERRITORIAL">Cap Territorial</option>
              </select>
            </div>
            {rol === "CAP_TERRITORIAL" && (
              <div>
                <label className="text-[10px] uppercase text-text-tertiary font-semibold block mb-4">Territori</label>
                <select
                  value={territori}
                  onChange={(e) => setTerritori(e.target.value)}
                  className="w-full px-8 py-5 bg-background border border-border rounded-small text-[12px] outline-none focus:border-text-primary"
                >
                  <option value="">— Selecciona territori —</option>
                  {TERRITORIS.map((t) => (
                    <option key={t.id} value={t.id}>{t.nom}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="flex items-center gap-8">
            <button
              onClick={handleSave}
              disabled={saving || (rol === "CAP_TERRITORIAL" && !territori)}
              className="flex items-center gap-6 text-[12px] font-medium px-10 py-5 rounded-small border border-text-primary text-text-primary hover:bg-surface disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {saving ? "Desant…" : hasRole ? "Actualitzar rol" : "Assignar rol"}
            </button>
            <button
              onClick={() => { setEditing(false); setConfirmRevoke(false); }}
              className="text-[12px] text-text-tertiary hover:text-text-primary transition-colors px-8"
            >
              Cancel·lar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Premsa Admin Panel ───────────────────────────────────────────────────────

interface PeriodicAdmin {
  id: string;
  nom: string;
  zona: string;
  url: string;
  rssUrl: string | null;
  idioma: string;
  categoria: string;
  actiu: boolean;
  status: "OK" | "ERROR" | "PENDENT";
  lastCheckAt: string | null;
  lastOkAt: string | null;
  errorMsg: string | null;
  _count: { noticies: number };
}

const CATEGORIA_LABELS: Record<string, string> = {
  general: "General",
  esportiu: "Esportiu",
  economic: "Econòmic",
  comarcal: "Comarcal",
  estatal: "Estatal",
};

const STATUS_CONFIG = {
  OK: { label: "En línia", color: "text-green-600", icon: CheckCircle2 },
  ERROR: { label: "Error", color: "text-red-600", icon: XCircle },
  PENDENT: { label: "Pendent", color: "text-gray-500", icon: Clock },
};

function PremsaAdminPanel() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [periodics, setPeriodics] = useState<PeriodicAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningCron, setRunningCron] = useState(false);
  const [runningRecover, setRunningRecover] = useState(false);
  const [cronResult, setCronResult] = useState<{ inserted: number; analyzed: number; errors: number; mode?: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    nom: "", zona: "", url: "", rssUrl: "", idioma: "ca", categoria: "general", actiu: true,
  });
  const [savingForm, setSavingForm] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("");

  async function loadPeriodics() {
    setLoading(true);
    try {
      const res = await fetch("/api/premsa/periodics?all=1");
      setPeriodics(await res.json());
    } catch { toastError("Error carregant periòdics"); }
    finally { setLoading(false); }
  }

  useEffect(() => { loadPeriodics(); }, []); // eslint-disable-line

  async function runCron(mode: "normal" | "recover" = "normal") {
    if (mode === "recover") { setRunningRecover(true); } else { setRunningCron(true); }
    setCronResult(null);
    try {
      const res = await fetch("/api/premsa/cron", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setCronResult({ inserted: data.scraping?.inserted ?? 0, analyzed: data.analyzed ?? 0, errors: data.scraping?.errors ?? 0, mode });
      toastSuccess(
        mode === "recover"
          ? `Recuperació completada: ${data.scraping?.inserted ?? 0} notícies noves`
          : `Cicle completat: ${data.scraping?.inserted ?? 0} noves notícies`
      );
      await loadPeriodics();
    } catch (err) { toastError(err instanceof Error ? err.message : "Error"); }
    finally { if (mode === "recover") { setRunningRecover(false); } else { setRunningCron(false); } }
  }

  function openCreate() {
    setEditingId(null);
    setForm({ nom: "", zona: "", url: "", rssUrl: "", idioma: "ca", categoria: "general", actiu: true });
    setShowForm(true);
  }

  function openEdit(p: PeriodicAdmin) {
    setEditingId(p.id);
    setForm({ nom: p.nom, zona: p.zona, url: p.url, rssUrl: p.rssUrl ?? "", idioma: p.idioma, categoria: p.categoria, actiu: p.actiu });
    setShowForm(true);
  }

  async function saveForm() {
    if (!form.nom.trim() || !form.url.trim()) { toastError("Nom i URL són obligatoris"); return; }
    setSavingForm(true);
    try {
      const payload = { ...form, rssUrl: form.rssUrl.trim() || null };
      const res = editingId
        ? await fetch(`/api/premsa/periodics/${editingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        : await fetch("/api/premsa/periodics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || "Error"); }
      toastSuccess(editingId ? "Periòdic actualitzat" : "Periòdic afegit");
      setShowForm(false);
      await loadPeriodics();
    } catch (err) { toastError(err instanceof Error ? err.message : "Error desant"); }
    finally { setSavingForm(false); }
  }

  async function toggleActiu(p: PeriodicAdmin) {
    await fetch(`/api/premsa/periodics/${p.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ actiu: !p.actiu }) });
    setPeriodics((prev) => prev.map((x) => x.id === p.id ? { ...x, actiu: !p.actiu } : x));
    toastSuccess(p.actiu ? `"${p.nom}" ocult` : `"${p.nom}" activat`);
  }

  async function deletePeriodicConfirm(id: string) {
    await fetch(`/api/premsa/periodics/${id}`, { method: "DELETE" });
    setPeriodics((prev) => prev.filter((p) => p.id !== id));
    setDeletingId(null);
    toastSuccess("Periòdic eliminat");
  }

  const stats = {
    total: periodics.length, actius: periodics.filter((p) => p.actiu).length,
    ok: periodics.filter((p) => p.status === "OK").length, errors: periodics.filter((p) => p.status === "ERROR").length,
  };
  const filtered = filterStatus ? periodics.filter((p) => filterStatus === "inactiu" ? !p.actiu : p.status === filterStatus) : periodics;

  return (
    <div className="space-y-16">
      <div className="grid grid-cols-4 gap-8">
        {[{ label: "Total", value: stats.total }, { label: "Actius", value: stats.actius, c: "text-green-600" }, { label: "En línia", value: stats.ok, c: "text-green-600" }, { label: "Errors", value: stats.errors, c: stats.errors > 0 ? "text-red-500" : undefined }].map((s) => (
          <div key={s.label} className="bg-surface border border-border rounded-card px-12 py-8 text-center">
            <p className={`text-[22px] font-bold ${s.c || "text-text-primary"}`}>{s.value}</p>
            <p className="text-[11px] text-text-tertiary">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-8">
        <div className="flex items-center gap-8">
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="text-[13px] border border-border rounded-small px-8 py-4 bg-background text-text-primary">
            <option value="">Tots</option>
            <option value="OK">En línia</option>
            <option value="ERROR">Amb error</option>
            <option value="PENDENT">Pendent</option>
            <option value="inactiu">Inactius</option>
          </select>
          <button onClick={loadPeriodics} disabled={loading} className="flex items-center gap-6 text-[13px] px-10 py-6 border border-border rounded-small text-text-secondary hover:text-text-primary transition-colors">
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refrescar
          </button>
        </div>
        <div className="flex items-center gap-8">
          <Button size="sm" variant="secondary" onClick={() => runCron("recover")} loading={runningRecover} disabled={runningCron || runningRecover} title="Torna a fer el scraping de tots els periòdics per recuperar notícies perdudes">
            <RefreshCw size={13} /> {runningRecover ? "Recuperant..." : "Recuperar d'ahir"}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => runCron("normal")} loading={runningCron} disabled={runningCron || runningRecover}>
            <Rss size={13} /> {runningCron ? "Executant..." : "Executar cicle ara"}
          </Button>
          <Button size="sm" onClick={openCreate}><Plus size={13} /> Afegir periòdic</Button>
        </div>
      </div>

      {cronResult && (
        <div className="flex items-center gap-16 text-[12px] bg-green-50 border border-green-200 rounded-card px-12 py-8">
          <CheckCircle2 size={14} className="text-green-600" />
          {cronResult.mode === "recover" && <span className="text-blue-600 font-medium text-[11px] uppercase tracking-wide">Recuperació</span>}
          <span className="text-green-700 font-medium">{cronResult.inserted} noves notícies importades</span>
          <span className="text-text-secondary">{cronResult.analyzed} analitzades per IA</span>
          {cronResult.errors > 0 && <span className="text-red-500">{cronResult.errors} periòdics amb error</span>}
        </div>
      )}

      {showForm && (
        <Card>
          <div className="flex items-center justify-between mb-12">
            <p className="text-section-label uppercase text-text-tertiary">{editingId ? "Editar periòdic" : "Nou periòdic"}</p>
            <button onClick={() => setShowForm(false)} className="text-text-tertiary hover:text-text-primary"><X size={16} /></button>
          </div>
          <div className="space-y-10">
            <div className="grid grid-cols-2 gap-8">
              <div>
                <label className="text-[11px] text-text-tertiary uppercase mb-4 block">Nom *</label>
                <input value={form.nom} onChange={(e) => setForm((f) => ({ ...f, nom: e.target.value }))}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="Ara, El Punt Avui..." />
              </div>
              <div>
                <label className="text-[11px] text-text-tertiary uppercase mb-4 block">Zona</label>
                <input value={form.zona} onChange={(e) => setForm((f) => ({ ...f, zona: e.target.value }))}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="Nacional (Catalunya)" />
              </div>
            </div>
            <div>
              <label className="text-[11px] text-text-tertiary uppercase mb-4 block">URL web *</label>
              <input value={form.url} onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="https://www.ara.cat" />
            </div>
            <div>
              <label className="text-[11px] text-text-tertiary uppercase mb-4 block">URL feed RSS/Atom</label>
              <input value={form.rssUrl} onChange={(e) => setForm((f) => ({ ...f, rssUrl: e.target.value }))}
                className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="https://... (deixar buit si no es coneix)" />
            </div>
            <div className="grid grid-cols-3 gap-8">
              <div>
                <label className="text-[11px] text-text-tertiary uppercase mb-4 block">Categoria</label>
                <select value={form.categoria} onChange={(e) => setForm((f) => ({ ...f, categoria: e.target.value }))}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none">
                  {Object.entries(CATEGORIA_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-text-tertiary uppercase mb-4 block">Idioma</label>
                <select value={form.idioma} onChange={(e) => setForm((f) => ({ ...f, idioma: e.target.value }))}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none">
                  <option value="ca">Català</option>
                  <option value="es">Castellà</option>
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-6 cursor-pointer">
                  <input type="checkbox" checked={form.actiu} onChange={(e) => setForm((f) => ({ ...f, actiu: e.target.checked }))} className="w-4 h-4 rounded" />
                  <span className="text-[13px] text-text-secondary">Actiu</span>
                </label>
              </div>
            </div>
            <div className="flex items-center gap-8 pt-4">
              <Button size="sm" onClick={saveForm} loading={savingForm}>{editingId ? "Desar canvis" : "Afegir periòdic"}</Button>
              <Button size="sm" variant="ghost" onClick={() => setShowForm(false)}>Cancel·lar</Button>
            </div>
          </div>
        </Card>
      )}

      {loading ? (
        <div className="space-y-8">{[1,2,3].map((i) => <div key={i} className="h-[60px] bg-surface border border-border rounded-card animate-pulse" />)}</div>
      ) : filtered.length === 0 ? (
        <p className="text-[13px] text-text-tertiary italic text-center py-16">
          {periodics.length === 0 ? "Cap periòdic configurat. Executa el seed per importar-los tots." : "Cap coincidència."}
        </p>
      ) : (
        <div className="space-y-4">
          {filtered.map((p) => {
            const sc = STATUS_CONFIG[p.status];
            const StatusIcon = sc.icon;
            return (
              <div key={p.id} className={`border rounded-card px-12 py-8 flex items-center gap-12 ${p.actiu ? "bg-white border-border" : "bg-surface border-border opacity-60"}`}>
                <StatusIcon size={14} className={`flex-shrink-0 ${sc.color}`} aria-label={sc.label} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-8 min-w-0">
                    <p className="text-[13px] font-medium text-text-primary truncate">{p.nom}</p>
                    <span className="text-[10px] px-6 py-1 rounded-pill border border-border text-text-tertiary flex-shrink-0">{CATEGORIA_LABELS[p.categoria] || p.categoria}</span>
                    {!p.rssUrl && <span className="text-[10px] px-6 py-1 rounded-pill border border-amber-300 text-amber-600 bg-amber-50 flex-shrink-0">Sense RSS</span>}
                  </div>
                  <div className="flex items-center gap-8 mt-1">
                    <p className="text-[11px] text-text-tertiary truncate">{p.zona}</p>
                    {p.lastCheckAt && <p className="text-[11px] text-text-tertiary flex-shrink-0">Check: {new Date(p.lastCheckAt).toLocaleString("ca-CA", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</p>}
                    <p className="text-[11px] text-text-tertiary flex-shrink-0">{p._count.noticies} notícies</p>
                  </div>
                  {p.status === "ERROR" && p.errorMsg && <p className="text-[11px] text-red-500 mt-1 truncate">{p.errorMsg}</p>}
                </div>
                <div className="flex items-center gap-6 flex-shrink-0">
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-text-tertiary hover:text-text-primary" title="Obrir web"><ExternalLink size={13} /></a>
                  <button onClick={() => openEdit(p)} className="text-text-tertiary hover:text-text-primary" title="Editar"><Pencil size={13} /></button>
                  <button onClick={() => toggleActiu(p)} className={`flex items-center px-6 py-3 rounded-small border transition-colors ${p.actiu ? "border-border text-text-tertiary hover:text-amber-600" : "border-green-300 text-green-600"}`} title={p.actiu ? "Ocultar" : "Activar"}>
                    {p.actiu ? <EyeOff size={11} /> : <Eye size={11} />}
                  </button>
                  {deletingId === p.id ? (
                    <div className="flex items-center gap-4">
                      <button onClick={() => deletePeriodicConfirm(p.id)} className="text-[11px] text-red-500 font-medium px-6 py-3 border border-red-200 rounded-small">Confirmar</button>
                      <button onClick={() => setDeletingId(null)} className="text-[11px] text-text-tertiary px-4">No</button>
                    </div>
                  ) : (
                    <button onClick={() => setDeletingId(p.id)} className="text-text-tertiary hover:text-red-500 transition-colors" title="Eliminar"><Trash2 size={13} /></button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
