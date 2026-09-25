"use client";

import { useState, useEffect, useRef } from "react";
import {
  X, Globe, Link2, Users, Check, Plus, Trash2, Copy,
  Loader2, FolderOpen, Clock, ChevronDown, Settings,
  Eye, Pencil, UsersRound,
} from "lucide-react";
import { useRouter } from "next/navigation";

type Permis = "LECTURA" | "ESCRIPTURA";

interface ShareEntry {
  id: string;
  tipus: "PUBLIC" | "USER" | "GRUP";
  token?: string | null;
  expiresAt?: string | null;
  permis: Permis;
  user?: { id: string; name: string | null; email: string } | null;
  grup?: { id: string; nom: string; color: string | null; _count: { membres: number } } | null;
}

type SearchResult =
  | { type: "user"; id: string; name: string | null; email: string }
  | { type: "group"; id: string; nom: string; color: string | null; membres: number };

interface DriveShareModalProps {
  nodeId: string;
  nodeName: string;
  nodeType?: "FITXER" | "CARPETA";
  onClose: () => void;
  /** Es crida quan canvia l'estat del node (p.ex. Espai Comú) perquè el pare refresqui el llistat */
  onChanged?: () => void;
}

const EXPIRY_OPTIONS = [
  { id: "never", label: "Mai" },
  { id: "7",     label: "7 dies" },
  { id: "30",    label: "30 dies" },
  { id: "90",    label: "90 dies" },
] as const;
type ExpiryId = (typeof EXPIRY_OPTIONS)[number]["id"];

function expiryIdToDate(id: ExpiryId): string | null {
  if (id === "never") return null;
  const d = new Date();
  d.setDate(d.getDate() + parseInt(id, 10));
  return d.toISOString();
}

function dateToExpiryId(dateStr: string | null | undefined): ExpiryId {
  if (!dateStr) return "never";
  const diff = Math.round((new Date(dateStr).getTime() - Date.now()) / 86_400_000);
  if (diff <= 8)  return "7";
  if (diff <= 31) return "30";
  return "90";
}

function formatExpiry(dateStr: string | null | undefined): string {
  if (!dateStr) return "Sense caducitat";
  const d = new Date(dateStr);
  return `Caduca ${d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" })}`;
}

function readLocalStorage(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

function isExpiryId(v: string): v is ExpiryId {
  return EXPIRY_OPTIONS.some((o) => o.id === v);
}

async function readError(res: Response, fallback: string): Promise<string> {
  const d = await res.json().catch(() => null);
  return (d && typeof d.error === "string" && d.error) || fallback;
}

/** Copia text al porta-retalls amb fallback per a contextos no segurs (HTTP) */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* prova el fallback */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function grupColor(color: string | null | undefined): string {
  return color ?? "#6366f1";
}

function PermisToggle({ value, onChange, disabled }: { value: Permis; onChange: (p: Permis) => void; disabled?: boolean }) {
  return (
    <div className={`flex items-center rounded-full border border-border bg-background p-[2px] gap-[2px] ${disabled ? "opacity-50" : ""}`}>
      <button
        onClick={() => !disabled && onChange("LECTURA")}
        title="Només lectura"
        className={`flex items-center gap-4 px-7 py-3 rounded-full text-[10px] font-medium transition-all ${
          value === "LECTURA"
            ? "bg-blue-100 text-blue-700"
            : "text-text-tertiary hover:text-text-secondary"
        }`}
      >
        <Eye size={10} /> Lectura
      </button>
      <button
        onClick={() => !disabled && onChange("ESCRIPTURA")}
        title="Lectura i escriptura"
        className={`flex items-center gap-4 px-7 py-3 rounded-full text-[10px] font-medium transition-all ${
          value === "ESCRIPTURA"
            ? "bg-green-100 text-green-700"
            : "text-text-tertiary hover:text-text-secondary"
        }`}
      >
        <Pencil size={10} /> Editar
      </button>
    </div>
  );
}

export function DriveShareModal({ nodeId, nodeName, nodeType, onClose, onChanged }: DriveShareModalProps) {
  const router = useRouter();
  const [loading, setLoading]             = useState(true);
  const [esCompartit, setEsCompartit]     = useState(false);
  const [shares, setShares]               = useState<ShareEntry[]>([]);
  const [copiedToken, setCopiedToken]     = useState(false);
  const [searchQuery, setSearchQuery]     = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching]         = useState(false);
  const [saving, setSaving]               = useState(false);
  const [expiryId, setExpiryId]           = useState<ExpiryId>("never");
  const [showExpiryPicker, setShowExpiryPicker] = useState(false);
  const [error, setError]                 = useState<string | null>(null);

  const expiryPickerRef = useRef<HTMLDivElement>(null);
  const debounceRef     = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbortRef  = useRef<AbortController | null>(null);
  const isFolder = nodeType === "CARPETA";

  useEffect(() => () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    searchAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    // Captura: l'Esc del modal no ha d'arribar a les dreceres globals de la pàgina
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        if (showExpiryPicker) { setShowExpiryPicker(false); return; }
        onClose();
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [onClose, showExpiryPicker]);

  useEffect(() => {
    if (!showExpiryPicker) return;
    function onClick(e: MouseEvent) {
      if (expiryPickerRef.current && !expiryPickerRef.current.contains(e.target as Node)) {
        setShowExpiryPicker(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [showExpiryPicker]);

  useEffect(() => {
    const ctrl = new AbortController();
    const stored = readLocalStorage("drive.share.expiryDays", "never");
    setExpiryId(isExpiryId(stored) ? stored : "never");
    setLoading(true);
    setError(null);
    fetch(`/api/drive/nodes/${nodeId}/share`, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(await readError(r, "No s'ha pogut carregar la compartició"));
        return r.json();
      })
      .then((d) => {
        setEsCompartit(d.esCompartit ?? false);
        const fetched: ShareEntry[] = Array.isArray(d.shares) ? d.shares : [];
        setShares(fetched);
        const pub = fetched.find((s) => s.tipus === "PUBLIC");
        if (pub) setExpiryId(dateToExpiryId(pub.expiresAt));
      })
      .catch((err) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Error de connexió");
      })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [nodeId]);

  // Debounced search (users + groups) — amb cancel·lació per evitar respostes desordenades
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    searchAbortRef.current?.abort();
    const q = searchQuery.trim();
    if (!q) { setSearchResults([]); setSearching(false); return; }
    debounceRef.current = setTimeout(async () => {
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      setSearching(true);
      try {
        const res = await fetch(`/api/drive/members?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (res.ok) {
          const data = await res.json();
          setSearchResults(Array.isArray(data) ? data : []);
        }
      } catch { /* abort o error de xarxa: es manté l'estat */ }
      finally {
        if (searchAbortRef.current === ctrl) setSearching(false);
      }
    }, 300);
  }, [searchQuery]);

  async function toggleEsCompartit() {
    const next = !esCompartit;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/share`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ esCompartit: next }),
      });
      if (!res.ok) { setError(await readError(res, "No s'ha pogut canviar l'Espai Comú")); return; }
      setEsCompartit(next);
      onChanged?.();
    } catch {
      setError("Error de connexió");
    } finally { setSaving(false); }
  }

  const publicShare = shares.find((s) => s.tipus === "PUBLIC");

  async function togglePublicShare() {
    setSaving(true);
    setError(null);
    try {
      if (publicShare) {
        const res = await fetch(`/api/drive/nodes/${nodeId}/share?shareId=${encodeURIComponent(publicShare.id)}`, { method: "DELETE" });
        if (!res.ok) { setError(await readError(res, "No s'ha pogut desactivar l'enllaç")); return; }
        setShares((prev) => prev.filter((s) => s.id !== publicShare.id));
      } else {
        const res = await fetch(`/api/drive/nodes/${nodeId}/share`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tipus: "PUBLIC", expiresAt: expiryIdToDate(expiryId) }),
        });
        if (!res.ok) { setError(await readError(res, "No s'ha pogut crear l'enllaç")); return; }
        const share: ShareEntry = await res.json();
        // Upsert: evita duplicats si ja existia un PUBLIC al servidor
        setShares((prev) => [...prev.filter((s) => s.tipus !== "PUBLIC" && s.id !== share.id), share]);
      }
    } catch {
      setError("Error de connexió");
    } finally { setSaving(false); }
  }

  async function updateExpiry(newId: ExpiryId) {
    setShowExpiryPicker(false);
    if (!publicShare) { setExpiryId(newId); return; }
    const prevId = expiryId;
    setExpiryId(newId);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/share`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipus: "PUBLIC", expiresAt: expiryIdToDate(newId) }),
      });
      if (!res.ok) {
        setExpiryId(prevId);
        setError(await readError(res, "No s'ha pogut canviar la caducitat"));
        return;
      }
      const updated = await res.json();
      setShares((prev) => prev.map((s) => s.id === publicShare.id
        ? { ...s, expiresAt: updated.expiresAt ?? null, token: s.token ?? updated.token }
        : s));
    } catch {
      setExpiryId(prevId);
      setError("Error de connexió");
    } finally { setSaving(false); }
  }

  async function addShare(result: SearchResult) {
    setSearchQuery(""); setSearchResults([]);
    if (result.type === "user" && shares.some((s) => s.tipus === "USER" && s.user?.id === result.id)) return;
    if (result.type === "group" && shares.some((s) => s.tipus === "GRUP" && s.grup?.id === result.id)) return;
    setSaving(true);
    setError(null);
    try {
      const body = result.type === "user"
        ? { tipus: "USER", userId: result.id, permis: "ESCRIPTURA" }
        : { tipus: "GRUP", grupId: result.id, permis: "ESCRIPTURA" };
      const res = await fetch(`/api/drive/nodes/${nodeId}/share`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) { setError(await readError(res, "No s'ha pogut compartir")); return; }
      const share: ShareEntry = await res.json();
      setShares((prev) => [...prev.filter((s) => s.id !== share.id), share]);
    } catch {
      setError("Error de connexió");
    } finally { setSaving(false); }
  }

  async function updatePermis(shareId: string, permis: Permis) {
    const share = shares.find((s) => s.id === shareId);
    if (!share || share.permis === permis) return;
    const prevPermis = share.permis;
    setError(null);
    setShares((prev) => prev.map((s) => s.id === shareId ? { ...s, permis } : s));
    const body = share.tipus === "USER"
      ? { tipus: "USER", userId: share.user?.id, permis }
      : { tipus: "GRUP", grupId: share.grup?.id, permis };
    let ok = false;
    let msg = "No s'ha pogut canviar el permís";
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/share`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      ok = res.ok;
      if (!ok) msg = await readError(res, msg);
    } catch { msg = "Error de connexió"; }
    if (!ok) {
      // Reverteix el canvi optimista
      setShares((prev) => prev.map((s) => s.id === shareId ? { ...s, permis: prevPermis } : s));
      setError(msg);
    }
  }

  async function removeShare(shareId: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/share?shareId=${encodeURIComponent(shareId)}`, { method: "DELETE" });
      if (!res.ok) { setError(await readError(res, "No s'ha pogut eliminar l'accés")); return; }
      setShares((prev) => prev.filter((s) => s.id !== shareId));
    } catch {
      setError("Error de connexió");
    } finally { setSaving(false); }
  }

  async function copyPublicLink() {
    if (!publicShare?.token) return;
    const ok = await copyText(`${window.location.origin}/share/${publicShare.token}`);
    if (!ok) { setError("No s'ha pogut copiar l'enllaç"); return; }
    setCopiedToken(true);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopiedToken(false), 2000);
  }

  const userAndGroupShares = shares.filter((s) => s.tipus === "USER" || s.tipus === "GRUP");

  // Filter out already-added users/groups from search results
  const filteredResults = searchResults.filter((r) => {
    if (r.type === "user") return !userAndGroupShares.some((s) => s.tipus === "USER" && s.user?.id === r.id);
    return !userAndGroupShares.some((s) => s.tipus === "GRUP" && s.grup?.id === r.id);
  });

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-16">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      <div role="dialog" aria-modal="true" aria-labelledby="drive-share-title"
        className="relative bg-surface border border-border rounded-card shadow-2xl w-full max-w-[460px] flex flex-col max-h-[92vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-20 py-14 border-b border-border shrink-0">
          <div className="flex items-center gap-10 min-w-0">
            {isFolder && <FolderOpen size={15} className="text-brand/60 shrink-0" />}
            <div className="min-w-0">
              <h2 id="drive-share-title" className="text-[14px] font-semibold text-text-primary">Compartir</h2>
              <p className="text-[11px] text-text-tertiary truncate mt-1">{nodeName}</p>
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0 ml-12">
            <button onClick={() => { onClose(); router.push("/arxius/configuracio"); }}
              className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors" title="Configuració">
              <Settings size={14} />
            </button>
            <button onClick={onClose} aria-label="Tancar" className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors">
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1 px-20 py-16 space-y-20">
          {error && (
            <div role="alert" className="px-12 py-8 text-[12px] text-red-600 bg-red-50 border border-red-100 rounded-small">
              {error}
            </div>
          )}
          {loading ? (
            <div className="flex justify-center py-24"><Loader2 size={20} className="animate-spin text-text-tertiary" /></div>
          ) : (
            <>
              {/* ─── Espai Comú ─── */}
              <div className="flex items-start gap-12">
                <div className="w-[36px] h-[36px] rounded-card bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                  <Globe size={16} className="text-blue-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium text-text-primary">Espai Comú</p>
                  <p className="text-[11px] text-text-tertiary mt-1">Visible per a tots els membres a l&apos;Espai Comú.</p>
                </div>
                <button onClick={toggleEsCompartit} disabled={saving}
                  role="switch" aria-checked={esCompartit} aria-label="Espai Comú"
                  className={`relative w-[40px] h-[22px] rounded-full transition-colors shrink-0 ${esCompartit ? "bg-brand" : "bg-border"} disabled:opacity-50`}>
                  <span className={`absolute top-[3px] left-[3px] w-[16px] h-[16px] rounded-full bg-white shadow transition-transform ${esCompartit ? "translate-x-[18px]" : "translate-x-0"}`} />
                </button>
              </div>

              <div className="h-px bg-border" />

              {/* ─── Enllaç públic ─── */}
              <div className="space-y-10">
                <div className="flex items-start gap-12">
                  <div className="w-[36px] h-[36px] rounded-card bg-purple-50 border border-purple-100 flex items-center justify-center shrink-0">
                    <Link2 size={16} className="text-purple-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-text-primary">Enllaç públic</p>
                    <p className="text-[11px] text-text-tertiary mt-1">
                      Qualsevol persona amb l&apos;enllaç pot accedir sense compte.
                      {isFolder && <span className="block mt-1 text-purple-600/80">Inclou tot el contingut de la carpeta.</span>}
                    </p>
                  </div>
                  <button onClick={togglePublicShare} disabled={saving}
                    role="switch" aria-checked={!!publicShare} aria-label="Enllaç públic"
                    className={`relative w-[40px] h-[22px] rounded-full transition-colors shrink-0 ${publicShare ? "bg-brand" : "bg-border"} disabled:opacity-50`}>
                    <span className={`absolute top-[3px] left-[3px] w-[16px] h-[16px] rounded-full bg-white shadow transition-transform ${publicShare ? "translate-x-[18px]" : "translate-x-0"}`} />
                  </button>
                </div>

                {publicShare && !publicShare.token && (
                  <p className="ml-[48px] text-[11px] text-text-tertiary italic">
                    Enllaç públic actiu. Desactiva&apos;l i torna&apos;l a activar per obtenir l&apos;URL.
                  </p>
                )}
                {publicShare?.token && (
                  <div className="ml-[48px] space-y-6">
                    <div className="flex items-center gap-8 px-10 py-8 bg-background border border-border rounded-small">
                      <p className="flex-1 text-[11px] text-text-tertiary truncate font-mono">
                        {`${window.location.origin}/share/${publicShare.token}`}
                      </p>
                      <button onClick={copyPublicLink}
                        className="shrink-0 flex items-center gap-4 px-8 py-4 rounded-[4px] bg-brand text-white text-[11px] font-medium hover:bg-brand/90 transition-colors">
                        {copiedToken ? <><Check size={11} /> Copiat</> : <><Copy size={11} /> Copiar</>}
                      </button>
                    </div>
                    <div ref={expiryPickerRef} className="relative">
                      <button onClick={() => setShowExpiryPicker((p) => !p)}
                        className="flex items-center gap-6 px-10 py-6 rounded-small border border-border bg-background hover:border-brand/40 transition-colors text-[11px] text-text-secondary">
                        <Clock size={11} className="text-text-tertiary" />
                        {formatExpiry(publicShare.expiresAt)}
                        <ChevronDown size={10} className={`text-text-tertiary transition-transform ${showExpiryPicker ? "rotate-180" : ""}`} />
                      </button>
                      {showExpiryPicker && (
                        <div className="absolute top-full mt-4 left-0 bg-surface border border-border rounded-small shadow-card z-10 overflow-hidden min-w-[160px]">
                          {EXPIRY_OPTIONS.map((opt) => (
                            <button key={opt.id} onClick={() => updateExpiry(opt.id)}
                              className={`w-full flex items-center gap-8 px-12 py-8 text-[12px] hover:bg-background transition-colors text-left ${expiryId === opt.id ? "text-brand font-medium" : "text-text-secondary"}`}>
                              {expiryId === opt.id ? <Check size={11} className="text-brand shrink-0" /> : <span className="w-[11px] shrink-0" />}
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {!publicShare && expiryId !== "never" && (
                  <div className="ml-[48px] flex items-center gap-6 text-[11px] text-text-tertiary">
                    <Clock size={11} />
                    <span>S&apos;aplicarà caducitat de <strong>{expiryId} dies</strong></span>
                  </div>
                )}
              </div>

              <div className="h-px bg-border" />

              {/* ─── Usuaris i grups ─── */}
              <div className="space-y-10">
                <div className="flex items-center gap-8">
                  <Users size={14} className="text-text-tertiary" />
                  <p className="text-[12px] font-medium text-text-secondary">Compartir amb usuaris o grups</p>
                </div>

                {/* Search */}
                <div className="relative">
                  <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cerca per nom, email o grup..."
                    aria-label="Cerca usuaris o grups"
                    className="w-full px-10 py-8 bg-background border border-border rounded-small text-[12px] outline-none focus:border-brand pr-28" />
                  <Plus size={13} className="absolute right-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
                </div>

                {/* Dropdown results */}
                {searchQuery.trim() && (searching || filteredResults.length > 0) && (
                  <div className="border border-border rounded-small overflow-hidden bg-surface shadow-card">
                    {searching ? (
                      <div className="flex items-center gap-8 px-12 py-8">
                        <Loader2 size={12} className="animate-spin text-text-tertiary" />
                        <span className="text-[12px] text-text-tertiary">Cercant...</span>
                      </div>
                    ) : filteredResults.length === 0 ? (
                      <p className="px-12 py-8 text-[12px] text-text-tertiary">Cap resultat</p>
                    ) : (
                      filteredResults.map((r) =>
                        r.type === "user" ? (
                          <button key={r.id} onClick={() => addShare(r)}
                            className="w-full flex items-center gap-10 px-12 py-8 hover:bg-background transition-colors text-left">
                            <div className="w-[28px] h-[28px] rounded-full bg-brand/10 text-brand flex items-center justify-center text-[11px] font-semibold shrink-0">
                              {((r.name || r.email || "?")[0] ?? "?").toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[12px] font-medium text-text-primary truncate">{r.name ?? "(sense nom)"}</p>
                              <p className="text-[11px] text-text-tertiary truncate">{r.email}</p>
                            </div>
                          </button>
                        ) : (
                          <button key={r.id} onClick={() => addShare(r)}
                            className="w-full flex items-center gap-10 px-12 py-8 hover:bg-background transition-colors text-left">
                            <div className="w-[28px] h-[28px] rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 text-white"
                              style={{ background: grupColor(r.color) }}>
                              <UsersRound size={14} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[12px] font-medium text-text-primary truncate">{r.nom}</p>
                              <p className="text-[11px] text-text-tertiary">{r.membres} membre{r.membres !== 1 ? "s" : ""}</p>
                            </div>
                          </button>
                        )
                      )
                    )}
                  </div>
                )}

                {/* Current shares */}
                {userAndGroupShares.length > 0 && (
                  <div className="space-y-2">
                    {userAndGroupShares.map((s) => (
                      <div key={s.id} className="flex items-center gap-10 py-6 px-4 rounded-small hover:bg-background transition-colors">
                        {s.tipus === "USER" ? (
                          <div className="w-[28px] h-[28px] rounded-full bg-brand/10 text-brand flex items-center justify-center text-[11px] font-semibold shrink-0">
                            {((s.user?.name || s.user?.email || "?")[0] ?? "?").toUpperCase()}
                          </div>
                        ) : (
                          <div className="w-[28px] h-[28px] rounded-full flex items-center justify-center text-white shrink-0"
                            style={{ background: grupColor(s.grup?.color) }}>
                            <UsersRound size={13} />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          {s.tipus === "USER" ? (
                            <>
                              <p className="text-[12px] font-medium text-text-primary truncate">{s.user?.name ?? "(sense nom)"}</p>
                              <p className="text-[11px] text-text-tertiary truncate">{s.user?.email}</p>
                            </>
                          ) : (
                            <>
                              <p className="text-[12px] font-medium text-text-primary truncate">{s.grup?.nom}</p>
                              <p className="text-[11px] text-text-tertiary">{s.grup?._count?.membres ?? 0} membres</p>
                            </>
                          )}
                        </div>
                        <PermisToggle value={s.permis} onChange={(p) => updatePermis(s.id, p)} disabled={saving} />
                        <button onClick={() => removeShare(s.id)} disabled={saving} aria-label="Eliminar accés"
                          className="text-text-tertiary hover:text-red-500 transition-colors shrink-0 disabled:opacity-50 ml-4" title="Eliminar accés">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {userAndGroupShares.length === 0 && !searchQuery.trim() && (
                  <p className="text-[11px] text-text-tertiary italic">Sense usuaris ni grups específics</p>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-20 py-12 border-t border-border shrink-0 flex items-center gap-8">
          <button onClick={onClose}
            className="flex-1 py-8 text-[13px] font-medium text-text-secondary border border-border rounded-small hover:bg-background transition-colors">
            Tancar
          </button>
          <button onClick={() => { onClose(); router.push("/arxius/configuracio"); }}
            className="flex items-center gap-6 px-12 py-8 text-[12px] text-text-tertiary border border-border rounded-small hover:bg-background hover:text-text-secondary transition-colors">
            <Settings size={13} /> Configuració
          </button>
        </div>
      </div>
    </div>
  );
}
