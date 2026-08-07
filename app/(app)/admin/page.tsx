"use client";

import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useMyPermissions, useUsers, useUpdateUser, useDeleteUser, useComissions, useCreateComissio, useParlamentPersons, useCreateParlamentPerson, useDeleteParlamentPerson, type UserRecord } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ShieldCheck, ShieldOff, Trash2, UserCircle, Plus, KeyRound, Ban, CheckCircle, ChevronDown, ChevronUp, FileUp, BookOpen, RefreshCw, Users, Layers, ScanText, Search, BrainCircuit, Bell, Eye, EyeOff, Newspaper, Rss, CheckCircle2, XCircle, Clock, ExternalLink, Pencil, X, MapPin, Globe, UsersRound, Loader2, Info, FileText, MessageCircle, QrCode, Power, PowerOff, PhoneCall, Send, Plug, Database } from "lucide-react";
import { TERRITORIS } from "@/lib/jovent-data";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertsPanel } from "@/components/ui/AlertsPanel";
import { ComarcaManager } from "@/components/admin/ComarcaManager";
import { WhatsAppPanel } from "@/components/admin/WhatsAppPanel";
import { McpKeysAdminPanel } from "@/components/admin/McpKeysAdminPanel";

export default function AdminPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const { data: users, isLoading } = useUsers();
  const { data: myPerms, isLoading: permsLoading } = useMyPermissions();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const { success: toastSuccess, error: toastError } = useToast();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = session?.user.role === "ADMIN";
  // Nivell efectiu d'una funcionalitat delegable (els admins sempre tenen accés total)
  const can = (key: string, min: "VIEW" | "EDIT" = "VIEW"): boolean => {
    if (isAdmin) return true;
    const level = myPerms?.effective?.[key] ?? "NONE";
    return min === "VIEW" ? level !== "NONE" : level === "EDIT";
  };

  // Fora els usuaris sense rol admin ni cap pestanya delegada
  if (session && !isAdmin && myPerms && myPerms.effective["admin"] === "NONE") {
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

  const [activeTab, setActiveTab] = useState<"usuaris" | "alertes" | "sistema" | "premsa" | "comarques" | "grups" | "whatsapp" | "mcp">("usuaris");

  const isWhatsAppAdmin = session?.user?.email === "xlbert@proton.me";

  // Cada pestanya està lligada a un permís delegable; els admins les veuen totes
  const tabGroups = [
    {
      label: "Usuaris i accés",
      tabs: [
        ...(can("admin.usuaris") ? [{ id: "usuaris" as const, label: "Usuaris", icon: Users }] : []),
        ...(can("admin.grups") ? [{ id: "grups" as const, label: "Grups", icon: UsersRound }] : []),
        ...(can("admin.alertes") ? [{ id: "alertes" as const, label: "Alertes", icon: Bell }] : []),
      ],
    },
    {
      label: "Contingut",
      tabs: [
        ...(can("admin.premsa") ? [{ id: "premsa" as const, label: "Premsa", icon: Newspaper }] : []),
        ...(can("admin.comarques") ? [{ id: "comarques" as const, label: "Comarques", icon: MapPin }] : []),
      ],
    },
    {
      label: "Sistema",
      tabs: [
        ...(can("admin.sistema") ? [{ id: "sistema" as const, label: "Sistema", icon: Layers }] : []),
        ...(can("admin.mcp") ? [{ id: "mcp" as const, label: "MCP", icon: Plug }] : []),
        ...(isWhatsAppAdmin ? [{ id: "whatsapp" as const, label: "WhatsApp", icon: MessageCircle }] : []),
      ],
    },
  ].filter((g) => g.tabs.length > 0);

  const visibleTabIds = tabGroups.flatMap((g) => g.tabs.map((t) => t.id));

  if (!isAdmin && permsLoading) {
    return (
      <div className="max-w-2xl space-y-24">
        <h1 className="text-page-title">Administració</h1>
        <div className="h-[120px] bg-surface border border-border rounded-card animate-pulse" />
      </div>
    );
  }

  const effectiveTab = visibleTabIds.includes(activeTab) ? activeTab : visibleTabIds[0];

  return (
    <div className="max-w-2xl space-y-24">
      {/* Header */}
      <div>
        <h1 className="text-page-title">Administració</h1>
      </div>

      {/* Tab nav agrupada */}
      <div className="flex flex-wrap items-end gap-x-20 gap-y-10 border-b border-border pb-0">
        {tabGroups.map((group) => (
          <div key={group.label}>
            <p className="text-[9px] font-bold tracking-[1.5px] uppercase text-text-tertiary/70 mb-2 px-2">
              {group.label}
            </p>
            <div className="flex items-end gap-0">
              {group.tabs.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center gap-6 px-12 py-10 text-[13px] font-medium transition-colors border-b-2 -mb-px ${
                    effectiveTab === id
                      ? "border-text-primary text-text-primary"
                      : "border-transparent text-text-tertiary hover:text-text-secondary"
                  }`}
                >
                  <Icon size={14} />
                  {label}
                </button>
              ))}
            </div>
          </div>
        ))}

        {/* Control de permisos: pàgina pròpia, només per a admins */}
        {isAdmin && (
          <div className="ml-auto">
            <Link
              href="/admin/permisos"
              className="flex items-center gap-6 px-12 py-10 text-[13px] font-medium text-text-tertiary hover:text-text-primary transition-colors border-b-2 border-transparent -mb-px"
            >
              <ShieldCheck size={14} />
              Permisos
              <ExternalLink size={11} className="opacity-60" />
            </Link>
          </div>
        )}
      </div>

      {error && (
        <p className="text-[13px] text-red-500 p-12 bg-red-50 border border-red-100 rounded-card">{error}</p>
      )}

      {/* ── Usuaris tab ─────────────────────────────────────────────── */}
      {effectiveTab === "usuaris" && (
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

      {/* ── Alertes tab ─────────────────────────────────────────────── */}
      {effectiveTab === "alertes" && (
        <AlertsPanel users={(users ?? []).map((u) => ({ id: u.id, name: u.name, email: u.email }))} />
      )}

      {/* ── Sistema tab ─────────────────────────────────────────────── */}
      {effectiveTab === "sistema" && (
        <SistemaPanel />
      )}

      {/* ── Premsa tab ─────────────────────────────────────────────── */}
      {effectiveTab === "premsa" && (
        <PremsaAdminPanel />
      )}

      {/* ── Comarques tab ───────────────────────────────────────────── */}
      {effectiveTab === "comarques" && (
        <ComarcaManager />
      )}

      {/* ── Grups tab ───────────────────────────────────────────────── */}
      {effectiveTab === "grups" && <GrupsPanel />}

      {/* ── WhatsApp tab (només per a xlbert@proton.me) ───────────────────── */}
      {effectiveTab === "whatsapp" && isWhatsAppAdmin && <WhatsAppPanel />}

      {/* ── MCP tab ─────────────────────────────────────────────────── */}
      {effectiveTab === "mcp" && <McpKeysAdminPanel />}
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

  // Backups state
  const [backupStatus, setBackupStatus] = useState<{
    lastBackup: { timestamp: string; outcome: string; details: Record<string, unknown> | null } | null;
    lastDrill: { timestamp: string; outcome: string; details: Record<string, unknown> | null } | null;
  } | null>(null);
  const [backupRunning, setBackupRunning] = useState(false);

  useEffect(() => { loadEmbeddingStats(); loadBackupStatus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadBackupStatus() {
    try {
      const res = await fetch("/api/admin/backup/status");
      if (res.ok) setBackupStatus(await res.json());
    } catch {}
  }

  async function handleRunBackup() {
    setBackupRunning(true);
    try {
      const res = await fetch("/api/admin/backup/run", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      toastSuccess(
        data.verified
          ? `Backup creat i verificat (${Math.round(data.sizeBytes / 1024)} KB)`
          : `Backup creat però la verificació ha fallat (${Math.round(data.sizeBytes / 1024)} KB)`
      );
      await loadBackupStatus();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error fent el backup");
    } finally {
      setBackupRunning(false);
    }
  }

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

      {/* Import PR */}
      <ImportPRSection />

      {/* Import */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">IMPORTACIÓ INTERVENCIONS</p>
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

      {/* Backups */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">CÒPIES DE SEGURETAT</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Dump xifrat de la base de dades cada dia a les 02:30, amb verificació automàtica i un
          simulacre real de restauració el dia 1 de cada mes.
        </p>
        <Button size="sm" variant="secondary" onClick={handleRunBackup} loading={backupRunning}>
          <Database size={13} />
          {backupRunning ? "Fent backup..." : "Executar backup ara"}
        </Button>

        {backupStatus && (
          <div className="mt-12 space-y-6 text-[12px]">
            <div className="flex items-center gap-8">
              <span className="text-text-tertiary w-[110px] shrink-0">Últim backup</span>
              {backupStatus.lastBackup ? (
                <>
                  <span className={backupStatus.lastBackup.outcome === "SUCCESS" ? "text-green-600" : "text-red-500"}>
                    {new Date(backupStatus.lastBackup.timestamp).toLocaleString("ca-ES")}
                  </span>
                  {backupStatus.lastBackup.details?.sizeBytes != null && (
                    <span className="text-text-tertiary">
                      ({Math.round(Number(backupStatus.lastBackup.details.sizeBytes) / 1024)} KB)
                    </span>
                  )}
                </>
              ) : (
                <span className="text-text-tertiary">Cap encara</span>
              )}
            </div>
            <div className="flex items-center gap-8">
              <span className="text-text-tertiary w-[110px] shrink-0">Simulacre restauració</span>
              {backupStatus.lastDrill ? (
                <span className={backupStatus.lastDrill.outcome === "SUCCESS" ? "text-green-600" : "text-red-500"}>
                  {new Date(backupStatus.lastDrill.timestamp).toLocaleString("ca-ES")}
                </span>
              ) : (
                <span className="text-text-tertiary">Cap encara (mensual, dia 1)</span>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

// ─── Import PR Section ────────────────────────────────────────────────────────

function ImportPRSection() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [genEmb, setGenEmb] = useState(false);
  const [embProgress, setEmbProgress] = useState<{ done: number; errors: number; skipped: number; total: number; currentTitol?: string } | null>(null);
  const [embDone, setEmbDone] = useState<{ done: number; skipped: number; errors: number; model: string } | null>(null);
  const [embStats, setEmbStats] = useState<{ total: number; withEmbedding: number; pending: number; provider: string; model: string } | null>(null);
  const [importResult, setImportResult] = useState<{ created: number; errors: number } | null>(null);

  // AI processing state
  const [aiRunning, setAiRunning] = useState(false);
  const [aiProgress, setAiProgress] = useState<{ done: number; errors: number; skipped: number; total: number; currentTitol?: string; subpropostes?: number; status?: string } | null>(null);
  const [aiDone, setAiDone] = useState<{ done: number; skipped: number; errors: number } | null>(null);
  const [aiStats, setAiStats] = useState<{ total: number; processed: number; pending: number } | null>(null);
  const [reprocessAll, setReprocessAll] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/embeddings/generate-pr")
      .then((r) => r.ok ? r.json() : null)
      .then((d) => d && setEmbStats(d))
      .catch(() => {});
    fetch("/api/propostes-resolucio/process-ai")
      .then((r) => r.ok ? r.json() : null)
      .then((d) => d && setAiStats(d))
      .catch(() => {});
  }, [embDone, aiDone]);

  async function handleFiles(files: FileList | File[]) {
    const pdfFiles = Array.from(files).filter((f) => /\.(pdf|docx|doc|txt)$/i.test(f.name));
    if (!pdfFiles.length) { toastError("Selecciona fitxers PDF, DOCX o TXT"); return; }
    setImporting(true); setImportResult(null);
    try {
      const fd = new FormData();
      pdfFiles.forEach((f) => fd.append("files", f));
      const res = await fetch("/api/import/propostes-resolucio", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error important");
      setImportResult({ created: data.created, errors: data.errors });
      if (data.created > 0) toastSuccess(`${data.created} proposta${data.created > 1 ? "es" : ""} importada${data.created > 1 ? "es" : ""}`);
      if (data.errors > 0) toastError(`${data.errors} error${data.errors > 1 ? "s" : ""} d'importació`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error important");
    } finally {
      setImporting(false);
    }
  }

  async function handleProcessAI() {
    setAiRunning(true); setAiProgress(null); setAiDone(null);
    try {
      const res = await fetch("/api/propostes-resolucio/process-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ onlyUnprocessed: !reprocessAll }),
      });
      if (!res.ok || !res.body) throw new Error(`Error ${res.status}`);
      const reader = res.body.getReader(); const decoder = new TextDecoder(); let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === "progress") setAiProgress({ done: msg.done, errors: msg.errors, skipped: msg.skipped, total: msg.total, currentTitol: msg.currentTitol, subpropostes: msg.subpropostes, status: msg.status });
            else if (msg.type === "done") {
              setAiDone({ done: msg.done, skipped: msg.skipped, errors: msg.errors });
              setAiProgress(null);
              if (msg.errors > 0) toastError(`Processament IA: ${msg.done} OK, ${msg.errors} errors`);
              else toastSuccess(`${msg.done} proposta${msg.done !== 1 ? "es" : ""} processada${msg.done !== 1 ? "es" : ""} amb IA`);
            }
            else if (msg.type === "error") throw new Error(msg.error);
          } catch {}
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error processant amb IA");
    } finally {
      setAiRunning(false);
    }
  }

  async function handleGenerateEmbPR() {
    setGenEmb(true); setEmbProgress(null); setEmbDone(null);
    try {
      const res = await fetch("/api/embeddings/generate-pr", { method: "POST" });
      if (!res.ok || !res.body) throw new Error(`Error ${res.status}`);
      const reader = res.body.getReader(); const decoder = new TextDecoder(); let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === "progress") setEmbProgress({ done: msg.done, errors: msg.errors, skipped: msg.skipped, total: msg.total, currentTitol: msg.currentTitol });
            else if (msg.type === "done") { setEmbDone({ done: msg.done, skipped: msg.skipped, errors: msg.errors, model: msg.model }); setEmbProgress(null); toastSuccess(`Embeddings PR: ${msg.done} generats`); }
            else if (msg.type === "error") throw new Error(msg.error);
          } catch {}
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error generant embeddings");
    } finally {
      setGenEmb(false);
    }
  }

  return (
    <section>
      <p className="text-section-label uppercase text-text-tertiary mb-4">IMPORTACIÓ PROPOSTES DE RESOLUCIÓ</p>
      <p className="text-[13px] text-text-secondary mb-12">
        Importa propostes de resolució des de fitxers PDF. El text s&apos;extreu automàticament del PDF.
        Normalment els fitxers es troben a <span className="font-mono text-[12px] bg-background border border-border px-6 py-1 rounded">Attachments-Fwd_ PRs</span>.
      </p>

      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files) handleFiles(e.dataTransfer.files); }}
        onClick={() => fileInputRef.current?.click()}
        className={`relative cursor-pointer border-2 border-dashed rounded-card p-20 text-center transition-all ${
          dragging ? "border-brand bg-brand-light" : "border-border hover:border-text-tertiary hover:bg-surface"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.doc,.txt"
          multiple
          className="hidden"
          onChange={(e) => e.target.files && handleFiles(e.target.files)}
        />
        {importing ? (
          <div className="flex items-center justify-center gap-8 text-text-secondary">
            <Loader2 size={16} className="animate-spin text-brand" />
            <span className="text-[13px]">Processant documents...</span>
          </div>
        ) : (
          <div className="space-y-6">
            <FileUp size={22} className="mx-auto text-text-tertiary" />
            <p className="text-[13px] font-medium text-text-secondary">Arrossega fitxers o fes clic per seleccionar</p>
            <p className="text-[11px] text-text-tertiary">Formats acceptats: PDF · DOCX · TXT — pots importar-ne múltiples alhora</p>
          </div>
        )}
      </div>

      {importResult && (
        <div className="mt-10 flex items-center gap-16 text-[12px]">
          {importResult.created > 0 && <span className="text-green-600">{importResult.created} importades</span>}
          {importResult.errors > 0 && <span className="text-red-500">{importResult.errors} errors</span>}
        </div>
      )}

      {/* Import JSON estructurat */}
      <ImportJSONEstructurat />

      {/* AI Structural Processing */}
      <div className="mt-16 pt-14 border-t border-border space-y-10">
        <div className="flex items-start justify-between gap-12 flex-wrap">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">Processament IA</p>
            <p className="text-[12px] text-text-secondary mt-3 max-w-md">
              Analitza el text amb IA i divideix cada document en propostes independents (presentador, comissió, exposició de motius, acords numerats, temes i etiquetes).
            </p>
          </div>
          {aiStats && !aiRunning && !aiDone && (
            <div className="text-right">
              <p className="text-[11px] text-text-tertiary">
                <span className="font-bold text-text-primary tabular-nums">{aiStats.processed}</span> / {aiStats.total} estructurades
              </p>
              {aiStats.pending > 0 && <p className="text-[11px] text-violet-600 font-medium">{aiStats.pending} pendents</p>}
              {aiStats.pending === 0 && aiStats.total > 0 && <p className="text-[11px] text-green-600 font-medium">Tot processat</p>}
            </div>
          )}
        </div>

        <div className="flex items-center gap-10 flex-wrap">
          <Button size="sm" onClick={handleProcessAI} loading={aiRunning} disabled={aiRunning}>
            <BrainCircuit size={13} />
            {aiRunning ? "Processant amb IA..." : (reprocessAll ? "Reprocessar totes" : "Processar pendents")}
          </Button>
          <label className="flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none">
            <input type="checkbox" checked={reprocessAll} onChange={(e) => setReprocessAll(e.target.checked)} className="rounded border-border" />
            Reprocessar totes (sobreescriu)
          </label>
        </div>

        {(aiRunning || aiProgress) && aiProgress && (
          <div className="space-y-6">
            <div className="w-full h-[5px] bg-border rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-violet-500 to-purple-600 transition-all duration-300"
                style={{ width: aiProgress.total > 0 ? `${Math.round(((aiProgress.done + aiProgress.errors + aiProgress.skipped) / aiProgress.total) * 100)}%` : "0%" }} />
            </div>
            <div className="flex gap-12 text-[12px] text-text-secondary flex-wrap">
              <span className="tabular-nums">{aiProgress.done + aiProgress.errors + aiProgress.skipped} / {aiProgress.total}</span>
              {aiProgress.done > 0 && <span className="text-green-600">{aiProgress.done} estructurades</span>}
              {aiProgress.skipped > 0 && <span className="text-text-tertiary">{aiProgress.skipped} sense text</span>}
              {aiProgress.errors > 0 && <span className="text-red-500">{aiProgress.errors} errors</span>}
            </div>
            {aiProgress.currentTitol && (
              <p className="text-[11px] text-text-tertiary truncate font-mono flex items-center gap-6">
                {aiProgress.status === "processing" && <Loader2 size={10} className="animate-spin text-violet-500 flex-shrink-0" />}
                {aiProgress.status === "ok" && <span className="text-green-500 flex-shrink-0">✓</span>}
                {aiProgress.status === "error" && <span className="text-red-500 flex-shrink-0">✗</span>}
                <span className="truncate">{aiProgress.currentTitol}</span>
                {aiProgress.subpropostes !== undefined && aiProgress.subpropostes > 1 && (
                  <span className="ml-2 text-violet-600 flex-shrink-0">({aiProgress.subpropostes} propostes)</span>
                )}
              </p>
            )}
          </div>
        )}

        {aiDone && !aiRunning && (
          <div className="space-y-4">
            <div className="w-full h-[5px] bg-border rounded-full overflow-hidden"><div className="h-full bg-green-500 w-full" /></div>
            <div className="flex gap-12 text-[12px]">
              <span className="text-green-600 font-medium">{aiDone.done} estructurades</span>
              {aiDone.skipped > 0 && <span className="text-text-tertiary">{aiDone.skipped} sense text</span>}
              {aiDone.errors > 0 && <span className="text-red-500">{aiDone.errors} errors</span>}
            </div>
          </div>
        )}
      </div>

      {/* Embeddings PR */}
      <div className="mt-16 pt-14 border-t border-border space-y-8">
        <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">Embeddings de Propostes</p>

        {embStats && !genEmb && !embDone && (
          <div className="flex items-center gap-16 text-[12px] text-text-secondary">
            <span className="text-text-tertiary">
              <span className="font-medium text-text-primary">{embStats.withEmbedding}</span>{" / "}{embStats.total} vectoritzades
            </span>
            {embStats.pending > 0 && <span className="text-amber-600 font-medium">{embStats.pending} pendents</span>}
            {embStats.pending === 0 && embStats.total > 0 && <span className="text-green-600 font-medium">Tot al dia</span>}
          </div>
        )}

        <Button size="sm" variant="secondary" onClick={handleGenerateEmbPR} loading={genEmb} disabled={genEmb}>
          <BrainCircuit size={13} />
          {genEmb ? "Generant..." : "Generar embeddings de PR"}
        </Button>

        {(genEmb || embProgress) && embProgress && (
          <div className="space-y-6">
            <div className="w-full h-[5px] bg-border rounded-full overflow-hidden">
              <div className="h-full bg-violet-500 transition-all duration-300"
                style={{ width: embProgress.total > 0 ? `${Math.round(((embProgress.done + embProgress.errors + embProgress.skipped) / embProgress.total) * 100)}%` : "0%" }} />
            </div>
            <div className="flex gap-12 text-[12px] text-text-secondary">
              <span className="tabular-nums">{embProgress.done + embProgress.errors + embProgress.skipped} / {embProgress.total}</span>
              {embProgress.done > 0 && <span className="text-green-600">{embProgress.done} generats</span>}
              {embProgress.errors > 0 && <span className="text-red-500">{embProgress.errors} errors</span>}
            </div>
            {embProgress.currentTitol && <p className="text-[11px] text-text-tertiary truncate font-mono">→ {embProgress.currentTitol}</p>}
          </div>
        )}

        {embDone && !genEmb && (
          <div className="space-y-4">
            <div className="w-full h-[5px] bg-border rounded-full overflow-hidden"><div className="h-full bg-green-500 w-full" /></div>
            <div className="flex gap-12 text-[12px]">
              <span className="text-green-600 font-medium">{embDone.done} generats</span>
              {embDone.skipped > 0 && <span className="text-text-tertiary">{embDone.skipped} sense text</span>}
              {embDone.errors > 0 && <span className="text-red-500">{embDone.errors} errors</span>}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// ─── Import JSON estructurat (PR ja parseades) ────────────────────────────────

const JSON_FORMAT_EXAMPLE = `{
  "propostes": [
    {
      "filename": "250SOS00001 - Foment del mecenatge esportiu.docx",
      "numero": "250SOS18062500001",
      "data": "2025-06-18",
      "titol": "Proposta sobre el foment del mecenatge esportiu",
      "estat": "PRESENTADA",
      "estructura": {
        "referencia": "250SOS18062500001",
        "presentador": "Sílvia Orriols Serra",
        "carrec": "presidenta-portaveu del Grup Mixt",
        "comissio": "Comissió d'Esports",
        "articles": "167 i 168",
        "tipusDocument": "individual",
        "tramRelacionat": null,
        "titolPrincipal": "Foment del mecenatge esportiu",
        "subpropostes": [
          {
            "numero": null,
            "titol": "Foment del mecenatge esportiu",
            "exposicioMotius": [
              "Paràgraf 1...",
              "Paràgraf 2..."
            ],
            "acords": [
              { "numero": "1", "text": "Acord 1..." },
              { "numero": "2", "text": "Acord 2..." }
            ],
            "destinatari": "Govern de la Generalitat"
          }
        ],
        "data": "2025-06-18",
        "signatari": "Sílvia Orriols Serra",
        "resum": "Resum de 2-3 frases del contingut.",
        "temesPrincipals": ["esport", "mecenatge", "fiscalitat"],
        "tags": ["mecenatge esportiu", "IRPF", "esport base"]
      }
    }
  ],
  "replaceExisting": false
}`;

function ImportJSONEstructurat() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [importing, setImporting] = useState(false);
  const [showFormat, setShowFormat] = useState(false);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [result, setResult] = useState<{ created: number; updated: number; errors: number; total: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleJSONFile(file: File) {
    setImporting(true); setResult(null);
    try {
      const text = await file.text();
      let parsed;
      try { parsed = JSON.parse(text); } catch { throw new Error("El fitxer no és un JSON vàlid"); }
      if (!Array.isArray(parsed?.propostes)) throw new Error('El JSON ha de contenir un camp "propostes" (array)');

      const res = await fetch("/api/import/propostes-estructurades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...parsed, replaceExisting }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);

      setResult({ created: data.created, updated: data.updated, errors: data.errors, total: data.total });
      const msg = `${data.created} noves, ${data.updated} actualitzades${data.errors > 0 ? `, ${data.errors} errors` : ""}`;
      if (data.errors > 0) toastError(`Importació JSON: ${msg}`);
      else toastSuccess(`Importació JSON: ${msg}`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error important JSON");
    } finally {
      setImporting(false);
    }
  }

  async function copyExample() {
    try {
      await navigator.clipboard.writeText(JSON_FORMAT_EXAMPLE);
      toastSuccess("Exemple copiat al porta-retalls");
    } catch {
      toastError("No s'ha pogut copiar");
    }
  }

  return (
    <div className="mt-16 pt-14 border-t border-border space-y-10">
      <div className="flex items-start justify-between gap-12 flex-wrap">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">Importació JSON estructurat</p>
          <p className="text-[12px] text-text-secondary mt-3 max-w-md">
            Importa propostes ja parseejades directament a la BD. Útil per migrar dades preparades fora del sistema.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-10 flex-wrap relative">
        <Button size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()} loading={importing} disabled={importing}>
          <FileUp size={13} />
          {importing ? "Important..." : "Importar JSON estructurat"}
        </Button>

        {/* Info button amb bocadillo */}
        <div className="relative">
          <button
            onClick={() => setShowFormat((v) => !v)}
            className={`w-[28px] h-[28px] rounded-full border flex items-center justify-center transition-colors ${
              showFormat
                ? "border-violet-400 bg-violet-100 text-violet-700"
                : "border-border bg-surface text-text-tertiary hover:text-violet-700 hover:border-violet-300"
            }`}
            title="Veure format esperat del JSON"
          >
            <Info size={13} />
          </button>

          {showFormat && (
            <>
              {/* Backdrop per tancar el popover */}
              <div className="fixed inset-0 z-[40]" onClick={() => setShowFormat(false)} />

              {/* Bocadillo */}
              <div className="absolute z-[41] top-[36px] left-1/2 -translate-x-1/2 w-[640px] max-w-[90vw] bg-surface border border-violet-200 rounded-card shadow-card-lg overflow-hidden">
                {/* Arrow */}
                <div className="absolute -top-[7px] left-1/2 -translate-x-1/2 w-[12px] h-[12px] bg-surface border-l border-t border-violet-200 rotate-45" />

                <div className="relative bg-gradient-to-r from-violet-50 to-purple-50 border-b border-violet-100 px-14 py-10 flex items-center justify-between gap-8">
                  <div className="flex items-center gap-8">
                    <div className="w-[24px] h-[24px] rounded-card bg-violet-500 text-white flex items-center justify-center">
                      <FileText size={11} />
                    </div>
                    <p className="text-[12px] font-semibold text-violet-900">Format del JSON</p>
                  </div>
                  <div className="flex items-center gap-6">
                    <button
                      onClick={copyExample}
                      className="flex items-center gap-4 text-[10px] font-medium text-violet-700 hover:text-violet-900 bg-white/70 hover:bg-white px-8 py-[3px] rounded-pill border border-violet-200 transition-colors"
                    >
                      Copiar exemple
                    </button>
                    <button onClick={() => setShowFormat(false)} className="text-violet-400 hover:text-violet-700">
                      <X size={13} />
                    </button>
                  </div>
                </div>

                <div className="px-14 py-12 space-y-8 text-[12px] text-text-secondary">
                  <p>
                    El JSON ha de tenir un camp arrel <code className="px-4 py-[1px] bg-background border border-border rounded text-[11px] font-mono text-violet-700">propostes</code> (array) i, opcionalment,{" "}
                    <code className="px-4 py-[1px] bg-background border border-border rounded text-[11px] font-mono text-violet-700">replaceExisting</code> (boolean).
                  </p>
                  <p>
                    Camps clau de cada proposta: <span className="text-text-primary font-medium">filename, numero, data (ISO YYYY-MM-DD), titol, estat, estructura</span>.
                  </p>
                  <p>
                    Dins de <span className="font-mono text-violet-700">estructura</span> hi van: referencia, presentador, càrrec, comissió, articles, tipusDocument (<span className="font-mono">individual | subsegüent_debat | transaccional</span>), subpropostes (cada una amb exposicioMotius com array de paràgrafs i acords numerats), resum, temesPrincipals, tags.
                  </p>
                </div>

                <div className="border-t border-violet-100 bg-background">
                  <p className="px-14 pt-8 pb-2 text-[10px] uppercase tracking-wider font-semibold text-text-tertiary">Exemple complet</p>
                  <pre className="px-14 pb-12 pt-4 text-[11px] font-mono text-text-primary leading-relaxed overflow-x-auto max-h-[360px] overflow-y-auto whitespace-pre">
{JSON_FORMAT_EXAMPLE}
                  </pre>
                </div>
              </div>
            </>
          )}
        </div>

        <label className="flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none">
          <input type="checkbox" checked={replaceExisting} onChange={(e) => setReplaceExisting(e.target.checked)} className="rounded border-border" />
          Sobreescriure si ja existeix
        </label>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleJSONFile(f);
            e.target.value = "";
          }}
        />
      </div>

      {result && (
        <div className="flex items-center gap-16 text-[12px] flex-wrap">
          {result.created > 0 && <span className="text-green-600 font-medium">{result.created} noves</span>}
          {result.updated > 0 && <span className="text-blue-600 font-medium">{result.updated} actualitzades</span>}
          {result.errors > 0 && <span className="text-red-500 font-medium">{result.errors} errors</span>}
          <span className="text-text-tertiary">de {result.total}</span>
        </div>
      )}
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

// ─── Grups Panel ──────────────────────────────────────────────────────────────

const GROUP_COLORS = ["#6366f1","#0ea5e9","#10b981","#f59e0b","#ef4444","#ec4899","#8b5cf6","#14b8a6"];

interface GrupData {
  id: string;
  nom: string;
  descripcio: string | null;
  color: string | null;
  _count: { membres: number };
  membres: { id: string; userId: string; user: { id: string; name: string | null; email: string } }[];
}

interface UserOption { id: string; name: string | null; email: string }

function GrupsPanel() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [grups, setGrups] = useState<GrupData[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [createNom, setCreateNom] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createColor, setCreateColor] = useState(GROUP_COLORS[0]);
  const [creating, setCreating] = useState(false);

  // Member add
  const [memberSearch, setMemberSearch] = useState<Record<string, string>>({});
  const [memberResults, setMemberResults] = useState<Record<string, UserOption[]>>({});
  const [memberDebounce, setMemberDebounce] = useState<Record<string, ReturnType<typeof setTimeout>>>({});

  // Edit
  const [editId, setEditId] = useState<string | null>(null);
  const [editNom, setEditNom] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editColor, setEditColor] = useState("");

  const { data: allUsers } = useUsers();

  useEffect(() => {
    fetch("/api/admin/grups")
      .then((r) => r.json())
      .then(setGrups)
      .catch(() => null)
      .finally(() => setLoading(false));
  }, []);

  async function createGrup() {
    if (!createNom.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/admin/grups", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: createNom.trim(), descripcio: createDesc.trim() || null, color: createColor }),
      });
      if (!res.ok) { const d = await res.json(); toastError(d.error ?? "Error"); return; }
      const grup = await res.json();
      setGrups((prev) => [...prev, grup].sort((a, b) => a.nom.localeCompare(b.nom)));
      setCreateNom(""); setCreateDesc(""); setCreateColor(GROUP_COLORS[0]); setShowCreate(false);
      toastSuccess("Grup creat");
    } finally { setCreating(false); }
  }

  async function deleteGrup(id: string) {
    if (!confirm("Eliminar el grup? Les comparticions associades també s'eliminaran.")) return;
    await fetch(`/api/admin/grups/${id}`, { method: "DELETE" });
    setGrups((prev) => prev.filter((g) => g.id !== id));
    toastSuccess("Grup eliminat");
  }

  async function saveEdit(id: string) {
    const res = await fetch(`/api/admin/grups/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom: editNom.trim(), descripcio: editDesc.trim() || null, color: editColor }),
    });
    if (!res.ok) { toastError("Error desant"); return; }
    const updated = await res.json();
    setGrups((prev) => prev.map((g) => g.id === id ? updated : g));
    setEditId(null);
    toastSuccess("Grup actualitzat");
  }

  async function addMembre(grupId: string, userId: string) {
    const res = await fetch(`/api/admin/grups/${grupId}/membres`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (!res.ok) { toastError("Error afegint membre"); return; }
    const membre = await res.json();
    setGrups((prev) => prev.map((g) => g.id === grupId
      ? { ...g, membres: [...g.membres, membre], _count: { membres: g._count.membres + 1 } }
      : g
    ));
    setMemberSearch((s) => ({ ...s, [grupId]: "" }));
    setMemberResults((r) => ({ ...r, [grupId]: [] }));
  }

  async function removeMembre(grupId: string, userId: string) {
    await fetch(`/api/admin/grups/${grupId}/membres?userId=${userId}`, { method: "DELETE" });
    setGrups((prev) => prev.map((g) => g.id === grupId
      ? { ...g, membres: g.membres.filter((m) => m.userId !== userId), _count: { membres: g._count.membres - 1 } }
      : g
    ));
  }

  function handleMemberSearchChange(grupId: string, val: string) {
    setMemberSearch((s) => ({ ...s, [grupId]: val }));
    if (memberDebounce[grupId]) clearTimeout(memberDebounce[grupId]);
    const t = setTimeout(async () => {
      if (!val.trim()) { setMemberResults((r) => ({ ...r, [grupId]: [] })); return; }
      const res = await fetch(`/api/admin/grups`);
      // Search from allUsers (already loaded)
      const q = val.toLowerCase();
      const grup = grups.find((g) => g.id === grupId);
      const existingIds = new Set(grup?.membres.map((m) => m.userId) ?? []);
      const results = (allUsers ?? []).filter(
        (u: UserOption) => !existingIds.has(u.id) && (
          (u.name ?? "").toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
        )
      ).slice(0, 8);
      setMemberResults((r) => ({ ...r, [grupId]: results }));
    }, 250);
    setMemberDebounce((d) => ({ ...d, [grupId]: t }));
  }

  if (loading) return <div className="flex justify-center py-24"><Loader2 size={20} className="animate-spin text-text-tertiary" /></div>;

  return (
    <div className="space-y-16">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-section-label uppercase text-text-tertiary">GRUPS D&apos;USUARIS</p>
          <p className="text-[12px] text-text-tertiary mt-2">Agrupa usuaris per compartir fitxers amb tot el grup a la vegada.</p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)} variant="outline" className="flex items-center gap-6 text-[12px]">
          <Plus size={13} /> Nou grup
        </Button>
      </div>

      {/* Create form */}
      {showCreate && (
        <Card className="p-16 space-y-12">
          <p className="text-[13px] font-semibold text-text-primary">Nou grup</p>
          <div className="space-y-8">
            <input value={createNom} onChange={(e) => setCreateNom(e.target.value)}
              placeholder="Nom del grup *"
              className="w-full px-10 py-8 border border-border rounded-small text-[12px] bg-background outline-none focus:border-brand" />
            <input value={createDesc} onChange={(e) => setCreateDesc(e.target.value)}
              placeholder="Descripció (opcional)"
              className="w-full px-10 py-8 border border-border rounded-small text-[12px] bg-background outline-none focus:border-brand" />
            <div className="flex items-center gap-8">
              <span className="text-[11px] text-text-tertiary">Color:</span>
              <div className="flex gap-6">
                {GROUP_COLORS.map((c) => (
                  <button key={c} onClick={() => setCreateColor(c)}
                    className={`w-[20px] h-[20px] rounded-full transition-all ${createColor === c ? "ring-2 ring-offset-1 ring-gray-400 scale-110" : ""}`}
                    style={{ background: c }} />
                ))}
              </div>
            </div>
          </div>
          <div className="flex gap-8">
            <button onClick={createGrup} disabled={!createNom.trim() || creating}
              className="flex items-center gap-6 px-14 py-8 bg-brand text-white text-[12px] font-medium rounded-small hover:bg-brand-hover disabled:opacity-50 transition-colors">
              {creating ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Crear
            </button>
            <button onClick={() => setShowCreate(false)}
              className="px-12 py-8 text-[12px] text-text-tertiary border border-border rounded-small hover:bg-background transition-colors">
              Cancel·lar
            </button>
          </div>
        </Card>
      )}

      {/* Groups list */}
      {grups.length === 0 ? (
        <p className="text-[13px] text-text-tertiary italic py-8">Encara no hi ha cap grup.</p>
      ) : (
        <div className="space-y-8">
          {grups.map((grup) => {
            const isExpanded = expandedId === grup.id;
            const isEditing = editId === grup.id;
            return (
              <Card key={grup.id} className="overflow-hidden">
                {/* Group header */}
                <div className="flex items-center gap-12 px-16 py-12">
                  <div className="w-[32px] h-[32px] rounded-full flex items-center justify-center text-white shrink-0"
                    style={{ background: grup.color ?? GROUP_COLORS[0] }}>
                    <UsersRound size={15} />
                  </div>
                  {isEditing ? (
                    <div className="flex-1 flex items-center gap-8 flex-wrap">
                      <input value={editNom} onChange={(e) => setEditNom(e.target.value)}
                        className="px-8 py-4 border border-border rounded-small text-[12px] bg-background outline-none focus:border-brand w-[160px]" />
                      <input value={editDesc} onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="Descripció"
                        className="px-8 py-4 border border-border rounded-small text-[12px] bg-background outline-none focus:border-brand flex-1 min-w-[120px]" />
                      <div className="flex gap-4">
                        {GROUP_COLORS.map((c) => (
                          <button key={c} onClick={() => setEditColor(c)}
                            className={`w-[18px] h-[18px] rounded-full transition-all ${editColor === c ? "ring-2 ring-offset-1 ring-gray-400 scale-110" : ""}`}
                            style={{ background: c }} />
                        ))}
                      </div>
                      <button onClick={() => saveEdit(grup.id)} className="px-10 py-4 bg-brand text-white text-[11px] rounded-small hover:bg-brand-hover">Desar</button>
                      <button onClick={() => setEditId(null)} className="px-10 py-4 border border-border text-[11px] rounded-small hover:bg-background">Cancel·lar</button>
                    </div>
                  ) : (
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-semibold text-text-primary">{grup.nom}</p>
                      {grup.descripcio && <p className="text-[11px] text-text-tertiary truncate">{grup.descripcio}</p>}
                      <p className="text-[11px] text-text-tertiary mt-1">{grup._count.membres} membre{grup._count.membres !== 1 ? "s" : ""}</p>
                    </div>
                  )}
                  {!isEditing && (
                    <div className="flex items-center gap-6 shrink-0">
                      <button onClick={() => { setEditId(grup.id); setEditNom(grup.nom); setEditDesc(grup.descripcio ?? ""); setEditColor(grup.color ?? GROUP_COLORS[0]); }}
                        className="p-6 text-text-tertiary hover:text-text-primary hover:bg-background rounded-small transition-colors" title="Editar">
                        <Pencil size={13} />
                      </button>
                      <button onClick={() => deleteGrup(grup.id)}
                        className="p-6 text-text-tertiary hover:text-red-500 hover:bg-background rounded-small transition-colors" title="Eliminar">
                        <Trash2 size={13} />
                      </button>
                      <button onClick={() => setExpandedId(isExpanded ? null : grup.id)}
                        className="p-6 text-text-tertiary hover:text-text-primary hover:bg-background rounded-small transition-colors">
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    </div>
                  )}
                </div>

                {/* Members section */}
                {isExpanded && !isEditing && (
                  <div className="border-t border-border px-16 py-12 space-y-10 bg-background/40">
                    {/* Add member search */}
                    <div className="relative">
                      <input
                        value={memberSearch[grup.id] ?? ""}
                        onChange={(e) => handleMemberSearchChange(grup.id, e.target.value)}
                        placeholder="Afegir membre per nom o email..."
                        className="w-full px-10 py-7 border border-border rounded-small text-[12px] bg-background outline-none focus:border-brand pr-28"
                      />
                      <Plus size={12} className="absolute right-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
                    </div>
                    {(memberResults[grup.id] ?? []).length > 0 && (
                      <div className="border border-border rounded-small overflow-hidden bg-surface shadow-card">
                        {(memberResults[grup.id] ?? []).map((u) => (
                          <button key={u.id} onClick={() => addMembre(grup.id, u.id)}
                            className="w-full flex items-center gap-10 px-12 py-8 hover:bg-background transition-colors text-left">
                            <div className="w-[26px] h-[26px] rounded-full bg-brand/10 text-brand flex items-center justify-center text-[10px] font-bold shrink-0">
                              {(u.name ?? u.email)[0].toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[12px] font-medium text-text-primary truncate">{u.name ?? "(sense nom)"}</p>
                              <p className="text-[11px] text-text-tertiary truncate">{u.email}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Current members */}
                    {grup.membres.length === 0 ? (
                      <p className="text-[11px] text-text-tertiary italic">Sense membres. Afegeix-ne per sobre.</p>
                    ) : (
                      <div className="space-y-2">
                        {grup.membres.map((m) => (
                          <div key={m.id} className="flex items-center gap-10 py-4">
                            <div className="w-[26px] h-[26px] rounded-full bg-brand/10 text-brand flex items-center justify-center text-[10px] font-bold shrink-0">
                              {(m.user.name ?? m.user.email)[0].toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[12px] font-medium text-text-primary truncate">{m.user.name ?? "(sense nom)"}</p>
                              <p className="text-[11px] text-text-tertiary truncate">{m.user.email}</p>
                            </div>
                            <button onClick={() => removeMembre(grup.id, m.userId)}
                              className="text-text-tertiary hover:text-red-500 transition-colors shrink-0" title="Eliminar del grup">
                              <X size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
