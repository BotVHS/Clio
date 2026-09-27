"use client";

import { useState, useEffect, useRef } from "react";
import {
  X, Globe, Link2, Users, Check, Plus, Trash2, Copy,
  Loader2, FolderOpen, Clock, ChevronDown, Settings,
  UsersRound, Search, Share2, Lock, AlertTriangle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/ui/Skeleton";
import { Avatar, DriveSheet, btn, inputClass } from "./preview/ui";
import { DriveFileRequestSection, type FileRequestEntry } from "./DriveFileRequestSection";
import { useDadesPersonalsConfirm } from "./DriveDadesPersonalsConfirm";
import { DriveShareKitOptions } from "./DriveShareKitOptions";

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

const PERMIS_OPTIONS: { id: Permis; label: string; hint: string }[] = [
  { id: "LECTURA", label: "Pot veure", hint: "Només lectura" },
  { id: "ESCRIPTURA", label: "Pot editar", hint: "Lectura i escriptura" },
];

/** Desplegable de permís (select natiu: accessible i còmode en mòbil) */
function PermisSelect({ value, onChange, disabled, label }: { value: Permis; onChange: (p: Permis) => void; disabled?: boolean; label: string }) {
  return (
    <div className="relative shrink-0">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Permis)}
        disabled={disabled}
        aria-label={`Permís de ${label}`}
        className="appearance-none min-h-[36px] pl-10 pr-28 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary cursor-pointer transition-colors hover:border-text-tertiary focus:border-brand outline-none disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {PERMIS_OPTIONS.map((o) => (
          <option key={o.id} value={o.id} title={o.hint}>{o.label}</option>
        ))}
      </select>
      <ChevronDown size={13} className="absolute right-8 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
    </div>
  );
}

function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: () => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      disabled={disabled}
      className="relative inline-flex items-center justify-center w-[48px] h-[40px] shrink-0 -my-6 disabled:opacity-50 disabled:cursor-not-allowed group"
    >
      <span className={`relative w-[40px] h-[22px] rounded-full transition-colors ${checked ? "bg-brand" : "bg-[#CBD5E1] group-hover:bg-text-tertiary"}`}>
        <span className={`absolute top-[3px] left-[3px] w-[16px] h-[16px] rounded-full bg-white shadow transition-transform duration-200 ${checked ? "translate-x-[18px]" : "translate-x-0"}`} />
      </span>
    </button>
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
  const [fileRequest, setFileRequest]     = useState<FileRequestEntry | null>(null);

  const expiryPickerRef = useRef<HTMLDivElement>(null);
  const debounceRef     = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbortRef  = useRef<AbortController | null>(null);
  const isFolder = nodeType === "CARPETA";
  const dpConfirm = useDadesPersonalsConfirm();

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
        const all: (ShareEntry | (FileRequestEntry & { permis: string }))[] = Array.isArray(d.shares) ? d.shares : [];
        // Les sol·licituds de fitxers (NOMES_PUJADA) es gestionen a la seva pròpia secció
        const request = all.find((s) => s.permis === "NOMES_PUJADA") ?? null;
        setFileRequest(request as FileRequestEntry | null);
        const fetched = all.filter((s) => s !== request) as ShareEntry[];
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
        const res = await dpConfirm.postShare(nodeId, { tipus: "PUBLIC", expiresAt: expiryIdToDate(expiryId) });
        if (!res) return; // RGPD: confirmació cancel·lada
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

  const publicUrl = publicShare?.token && typeof window !== "undefined"
    ? `${window.location.origin}/share/${publicShare.token}`
    : null;
  const expired = !!publicShare?.expiresAt && new Date(publicShare.expiresAt).getTime() < Date.now();
  const q = searchQuery.trim();

  return (
    <DriveSheet
      onClose={onClose}
      icon={isFolder ? <FolderOpen size={17} /> : <Share2 size={17} />}
      title="Compartir"
      subtitle={<span title={nodeName}>{nodeName}</span>}
      widthClass="sm:max-w-[520px]"
      headerActions={
        <button
          type="button"
          onClick={() => { onClose(); router.push("/arxius/configuracio"); }}
          className={btn.icon}
          title="Configuració de compartició"
          aria-label="Configuració de compartició"
        >
          <Settings size={16} />
        </button>
      }
      footer={
        <div className="flex items-center justify-between gap-8">
          <p className="text-[11px] text-text-tertiary min-w-0 truncate" aria-live="polite">
            {saving ? <span className="inline-flex items-center gap-6"><Loader2 size={11} className="animate-spin" /> Desant canvis…</span> : "Els canvis es desen automàticament."}
          </p>
          <button type="button" onClick={onClose} className={`${btn.primary} shrink-0`}>
            Fet
          </button>
        </div>
      }
    >
      <div className="px-16 sm:px-20 py-16 space-y-20">
        {error && (
          <div role="alert" className="flex items-start gap-8 px-12 py-10 text-[12px] text-red-700 bg-red-50 border border-red-100 rounded-small">
            <AlertTriangle size={14} className="shrink-0 mt-[1px]" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Descartar error" className="text-red-500 hover:text-red-700 shrink-0">
              <X size={13} />
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-20" aria-busy="true" aria-label="Carregant">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-10">
                <Skeleton className="h-[11px] w-[110px]" />
                <div className="flex items-center gap-12">
                  <Skeleton className="w-[36px] h-[36px] rounded-full shrink-0" />
                  <div className="flex-1 space-y-6">
                    <Skeleton className="h-[12px] w-2/3" />
                    <Skeleton className="h-[10px] w-1/2" />
                  </div>
                  <Skeleton className="w-[40px] h-[22px] rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* ─── Persones i grups ─── */}
            <section aria-labelledby="share-people-title" className="space-y-10">
              <h3 id="share-people-title" className="text-section-label uppercase text-text-tertiary flex items-center gap-6">
                <Users size={12} /> Persones i grups
              </h3>

              <div className="relative">
                <Search size={14} className="absolute left-12 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
                <input
                  data-autofocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Afegeix persones o grups per nom o email…"
                  aria-label="Cerca usuaris o grups"
                  role="combobox"
                  aria-expanded={!!q}
                  aria-controls="share-search-results"
                  aria-autocomplete="list"
                  className={`${inputClass} pl-32 pr-32`}
                />
                {searching && <Loader2 size={14} className="absolute right-12 top-1/2 -translate-y-1/2 animate-spin text-text-tertiary" />}

                {q && (
                  <div
                    id="share-search-results"
                    role="listbox"
                    className="absolute left-0 right-0 top-full mt-4 z-10 max-h-[260px] overflow-y-auto border border-border rounded-small bg-surface shadow-card-hover py-4"
                  >
                    {searching && filteredResults.length === 0 ? (
                      <p className="px-12 py-10 text-[12px] text-text-tertiary">Cercant…</p>
                    ) : filteredResults.length === 0 ? (
                      <p className="px-12 py-10 text-[12px] text-text-tertiary">Cap resultat per &quot;{q}&quot;</p>
                    ) : (
                      filteredResults.map((r) => (
                        <button
                          key={`${r.type}-${r.id}`}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onClick={() => addShare(r)}
                          className="w-full flex items-center gap-10 px-12 min-h-[44px] py-6 hover:bg-background focus-visible:bg-background transition-colors text-left"
                        >
                          {r.type === "user" ? (
                            <Avatar name={r.name || r.email} size={30} />
                          ) : (
                            <span className="w-[30px] h-[30px] rounded-full flex items-center justify-center text-white shrink-0" style={{ background: grupColor(r.color) }}>
                              <UsersRound size={14} />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-medium text-text-primary truncate">{r.type === "user" ? (r.name ?? "(sense nom)") : r.nom}</span>
                            <span className="block text-[11px] text-text-secondary truncate">
                              {r.type === "user" ? r.email : `Grup · ${r.membres} membre${r.membres !== 1 ? "s" : ""}`}
                            </span>
                          </span>
                          <Plus size={14} className="text-text-tertiary shrink-0" />
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {userAndGroupShares.length > 0 ? (
                <ul className="divide-y divide-border border border-border rounded-small">
                  {userAndGroupShares.map((s) => {
                    const label = s.tipus === "USER" ? (s.user?.name ?? s.user?.email ?? "(sense nom)") : (s.grup?.nom ?? "Grup");
                    return (
                      <li key={s.id} className="flex items-center gap-10 px-10 py-8">
                        {s.tipus === "USER" ? (
                          <Avatar name={s.user?.name || s.user?.email} size={30} />
                        ) : (
                          <span className="w-[30px] h-[30px] rounded-full flex items-center justify-center text-white shrink-0" style={{ background: grupColor(s.grup?.color) }}>
                            <UsersRound size={14} />
                          </span>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-medium text-text-primary truncate">{label}</p>
                          <p className="text-[11px] text-text-secondary truncate">
                            {s.tipus === "USER" ? s.user?.email : `Grup · ${s.grup?._count?.membres ?? 0} membres`}
                          </p>
                        </div>
                        <PermisSelect value={s.permis} onChange={(p) => updatePermis(s.id, p)} disabled={saving} label={label} />
                        <button
                          type="button"
                          onClick={() => removeShare(s.id)}
                          disabled={saving}
                          aria-label={`Treure l'accés a ${label}`}
                          title="Treure l'accés"
                          className={`${btn.icon} hover:!text-red-600 hover:!bg-red-50`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : !q ? (
                <p className="flex items-center gap-8 px-12 py-10 text-[12px] text-text-secondary bg-background border border-dashed border-border rounded-small">
                  <Lock size={13} className="text-text-tertiary shrink-0" />
                  Només tu hi tens accés. Cerca persones o grups per compartir-ho.
                </p>
              ) : null}
            </section>

            {/* ─── Enllaç públic ─── */}
            <section aria-labelledby="share-link-title" className="space-y-10">
              <h3 id="share-link-title" className="text-section-label uppercase text-text-tertiary flex items-center gap-6">
                <Link2 size={12} /> Enllaç públic
              </h3>
              <div className={`rounded-small border transition-colors ${publicShare ? "border-brand/30 bg-brand-light/40" : "border-border"}`}>
                <div className="flex items-start gap-12 p-12">
                  <span className={`w-[36px] h-[36px] rounded-full flex items-center justify-center shrink-0 transition-colors ${publicShare ? "bg-brand text-white" : "bg-background text-text-tertiary border border-border"}`}>
                    <Link2 size={16} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-text-primary">
                      {publicShare ? "Qualsevol persona amb l'enllaç" : "Enllaç desactivat"}
                    </p>
                    <p className="text-[12px] text-text-secondary mt-2 leading-snug">
                      {publicShare ? "Pot veure i descarregar sense iniciar sessió." : "Activa'l per compartir amb persones sense compte."}
                      {isFolder && publicShare && <span className="block mt-2 text-brand">Inclou tot el contingut de la carpeta.</span>}
                    </p>
                  </div>
                  <Switch checked={!!publicShare} onChange={togglePublicShare} disabled={saving} label="Enllaç públic" />
                </div>

                {publicShare && !publicShare.token && (
                  <p className="px-12 pb-12 text-[12px] text-text-secondary">
                    Enllaç públic actiu. Desactiva&apos;l i torna&apos;l a activar per obtenir l&apos;URL.
                  </p>
                )}

                {publicUrl && (
                  <div className="px-12 pb-12 space-y-10">
                    <div className="flex items-stretch gap-6">
                      <input
                        readOnly
                        value={publicUrl}
                        aria-label="URL de l'enllaç públic"
                        onFocus={(e) => e.currentTarget.select()}
                        className={`${inputClass} font-mono text-[12px] text-text-secondary bg-surface`}
                      />
                      <button
                        type="button"
                        onClick={copyPublicLink}
                        className={`${copiedToken ? `${btn.secondary} !text-green-700 !border-green-200 !bg-green-50` : btn.primary} shrink-0 min-w-[96px]`}
                        aria-live="polite"
                      >
                        {copiedToken ? <><Check size={14} /> Copiat</> : <><Copy size={14} /> Copiar</>}
                      </button>
                    </div>
                    <div ref={expiryPickerRef} className="relative flex items-center gap-8 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setShowExpiryPicker((p) => !p)}
                        aria-haspopup="listbox"
                        aria-expanded={showExpiryPicker}
                        className={`inline-flex items-center gap-6 min-h-[32px] px-10 rounded-pill border text-[12px] font-medium transition-colors ${
                          expired
                            ? "bg-red-50 border-red-200 text-red-700"
                            : publicShare?.expiresAt
                              ? "bg-amber-50 border-amber-200 text-amber-800 hover:border-amber-300"
                              : "bg-surface border-border text-text-secondary hover:border-text-tertiary"
                        }`}
                      >
                        <Clock size={12} />
                        {expired ? "Caducat" : formatExpiry(publicShare?.expiresAt)}
                        <ChevronDown size={12} className={`transition-transform ${showExpiryPicker ? "rotate-180" : ""}`} />
                      </button>
                      {showExpiryPicker && (
                        <div role="listbox" aria-label="Caducitat" className="absolute top-full mt-4 left-0 bg-surface border border-border rounded-small shadow-card-hover z-10 overflow-hidden min-w-[180px] py-4">
                          {EXPIRY_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              role="option"
                              aria-selected={expiryId === opt.id}
                              onClick={() => updateExpiry(opt.id)}
                              className={`w-full flex items-center gap-8 px-12 min-h-[38px] text-[13px] hover:bg-background transition-colors text-left ${expiryId === opt.id ? "text-brand font-medium" : "text-text-primary"}`}
                            >
                              {expiryId === opt.id ? <Check size={13} className="text-brand shrink-0" /> : <span className="w-[13px] shrink-0" />}
                              {opt.id === "never" ? "Sense caducitat" : `Caduca en ${opt.label}`}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {publicShare && <DriveShareKitOptions shareId={publicShare.id} isFolder={isFolder} />}
                  </div>
                )}

                {!publicShare && expiryId !== "never" && (
                  <p className="flex items-center gap-6 px-12 pb-12 text-[12px] text-text-secondary">
                    <Clock size={12} className="text-text-tertiary" />
                    S&apos;aplicarà una caducitat de <strong className="font-semibold text-text-primary">{expiryId} dies</strong>
                  </p>
                )}
              </div>
            </section>

            {isFolder && <DriveFileRequestSection nodeId={nodeId} initial={fileRequest} onError={setError} />}

            {/* ─── Espai Comú ─── */}
            <section aria-labelledby="share-comu-title" className="space-y-10">
              <h3 id="share-comu-title" className="text-section-label uppercase text-text-tertiary flex items-center gap-6">
                <Globe size={12} /> Espai Comú
              </h3>
              <div className={`flex items-start gap-12 p-12 rounded-small border transition-colors ${esCompartit ? "border-brand/30 bg-brand-light/40" : "border-border"}`}>
                <span className={`w-[36px] h-[36px] rounded-full flex items-center justify-center shrink-0 transition-colors ${esCompartit ? "bg-brand text-white" : "bg-background text-text-tertiary border border-border"}`}>
                  <Globe size={16} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium text-text-primary">Publicar a l&apos;Espai Comú</p>
                  <p className="text-[12px] text-text-secondary mt-2 leading-snug">Visible per a tots els membres de l&apos;equip.</p>
                </div>
                <Switch checked={esCompartit} onChange={toggleEsCompartit} disabled={saving} label="Espai Comú" />
              </div>
            </section>
          </>
        )}
      </div>
      {dpConfirm.element}
    </DriveSheet>
  );
}
