"use client";

import { useState, useEffect, useRef } from "react";
import {
  X, Globe, Link2, Users, Check, Plus, Trash2, Copy,
  Loader2, FolderOpen, Clock, ChevronDown, Settings,
} from "lucide-react";
import { useRouter } from "next/navigation";

interface ShareUser {
  id: string;
  name: string | null;
  email: string;
}

interface ShareEntry {
  id: string;
  tipus: "PUBLIC" | "USER";
  token?: string | null;
  expiresAt?: string | null;
  user?: { id: string; name: string | null; email: string } | null;
}

interface DriveShareModalProps {
  nodeId: string;
  nodeName: string;
  nodeType?: "FITXER" | "CARPETA";
  onClose: () => void;
}

// ─── Expiry options ───────────────────────────────────────────────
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
  return localStorage.getItem(key) ?? fallback;
}

export function DriveShareModal({
  nodeId,
  nodeName,
  nodeType,
  onClose,
}: DriveShareModalProps) {
  const router = useRouter();
  const [loading, setLoading]           = useState(true);
  const [esCompartit, setEsCompartit]   = useState(false);
  const [shares, setShares]             = useState<ShareEntry[]>([]);
  const [copiedToken, setCopiedToken]   = useState(false);
  const [searchQuery, setSearchQuery]   = useState("");
  const [searchResults, setSearchResults] = useState<ShareUser[]>([]);
  const [searching, setSearching]       = useState(false);
  const [saving, setSaving]             = useState(false);

  // Expiry state for new/existing public share
  const [expiryId, setExpiryId]         = useState<ExpiryId>("never");
  const [showExpiryPicker, setShowExpiryPicker] = useState(false);
  const expiryPickerRef = useRef<HTMLDivElement>(null);

  const searchRef   = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isFolder = nodeType === "CARPETA";

  // Close on Escape / click outside expiry picker
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showExpiryPicker) { setShowExpiryPicker(false); return; }
        onClose();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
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

  // Load share state + default expiry from localStorage
  useEffect(() => {
    const defaultExpiry = readLocalStorage("drive.share.expiryDays", "never") as ExpiryId;
    setExpiryId(defaultExpiry);

    fetch(`/api/drive/nodes/${nodeId}/share`)
      .then((r) => r.json())
      .then((d) => {
        setEsCompartit(d.esCompartit ?? false);
        const fetchedShares: ShareEntry[] = d.shares ?? [];
        setShares(fetchedShares);
        // If there's already a public share, sync its expiry
        const pub = fetchedShares.find((s) => s.tipus === "PUBLIC");
        if (pub) setExpiryId(dateToExpiryId(pub.expiresAt));
      })
      .catch(() => null)
      .finally(() => setLoading(false));
  }, [nodeId]);

  // Debounced user search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!searchQuery.trim()) { setSearchResults([]); return; }
    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/drive/members?q=${encodeURIComponent(searchQuery)}`);
        if (res.ok) setSearchResults(await res.json());
      } finally {
        setSearching(false);
      }
    }, 300);
  }, [searchQuery]);

  async function toggleEsCompartit() {
    const next = !esCompartit;
    setSaving(true);
    try {
      await fetch(`/api/drive/nodes/${nodeId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ esCompartit: next }),
      });
      setEsCompartit(next);
    } finally {
      setSaving(false);
    }
  }

  const publicShare = shares.find((s) => s.tipus === "PUBLIC");

  async function togglePublicShare() {
    setSaving(true);
    try {
      if (publicShare) {
        await fetch(`/api/drive/nodes/${nodeId}/share?shareId=${publicShare.id}`, { method: "DELETE" });
        setShares((prev) => prev.filter((s) => s.id !== publicShare.id));
      } else {
        const expiresAt = expiryIdToDate(expiryId);
        const res = await fetch(`/api/drive/nodes/${nodeId}/share`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tipus: "PUBLIC", expiresAt }),
        });
        if (res.ok) {
          const share = await res.json();
          setShares((prev) => [...prev, share]);
        }
      }
    } finally {
      setSaving(false);
    }
  }

  async function updateExpiry(newId: ExpiryId) {
    setExpiryId(newId);
    setShowExpiryPicker(false);
    if (!publicShare) return; // not yet created, will apply when created
    setSaving(true);
    try {
      const expiresAt = expiryIdToDate(newId);
      const res = await fetch(`/api/drive/nodes/${nodeId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipus: "PUBLIC", expiresAt }),
      });
      if (res.ok) {
        const updated = await res.json();
        setShares((prev) => prev.map((s) => (s.id === publicShare.id ? { ...s, expiresAt: updated.expiresAt } : s)));
      }
    } finally {
      setSaving(false);
    }
  }

  async function addUserShare(user: ShareUser) {
    setSearchQuery("");
    setSearchResults([]);
    if (shares.some((s) => s.tipus === "USER" && s.user?.id === user.id)) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipus: "USER", userId: user.id }),
      });
      if (res.ok) {
        const share = await res.json();
        setShares((prev) => [...prev, share]);
      }
    } finally {
      setSaving(false);
    }
  }

  async function removeShare(shareId: string) {
    setSaving(true);
    try {
      await fetch(`/api/drive/nodes/${nodeId}/share?shareId=${shareId}`, { method: "DELETE" });
      setShares((prev) => prev.filter((s) => s.id !== shareId));
    } finally {
      setSaving(false);
    }
  }

  function copyPublicLink() {
    if (!publicShare?.token) return;
    const url = `${window.location.origin}/share/${publicShare.token}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    });
  }

  const userShares = shares.filter((s) => s.tipus === "USER");
  const filteredResults = searchResults.filter(
    (u) => !userShares.some((s) => s.user?.id === u.id)
  );

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-16">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-surface border border-border rounded-card shadow-2xl w-full max-w-[440px] flex flex-col max-h-[92vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-20 py-14 border-b border-border shrink-0">
          <div className="flex items-center gap-10 min-w-0">
            {isFolder && <FolderOpen size={15} className="text-brand/60 shrink-0" />}
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold text-text-primary">Compartir</h2>
              <p className="text-[11px] text-text-tertiary truncate mt-1">{nodeName}</p>
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0 ml-12">
            <button
              onClick={() => { onClose(); router.push("/arxius/configuracio"); }}
              className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors"
              title="Configuració de compartició"
            >
              <Settings size={14} />
            </button>
            <button onClick={onClose} className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors">
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1 px-20 py-16 space-y-20">
          {loading ? (
            <div className="flex justify-center py-24">
              <Loader2 size={20} className="animate-spin text-text-tertiary" />
            </div>
          ) : (
            <>
              {/* ─── Espai Comú ─── */}
              <div className="space-y-8">
                <div className="flex items-start gap-12">
                  <div className="w-[36px] h-[36px] rounded-card bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                    <Globe size={16} className="text-blue-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-text-primary">Espai Comú</p>
                    <p className="text-[11px] text-text-tertiary mt-1">
                      Visible per a tots els membres de Clio a l&apos;Espai Comú.
                    </p>
                  </div>
                  <button
                    onClick={toggleEsCompartit}
                    disabled={saving}
                    className={`relative w-[40px] h-[22px] rounded-full transition-colors shrink-0 ${
                      esCompartit ? "bg-brand" : "bg-border"
                    } disabled:opacity-50`}
                  >
                    <span
                      className={`absolute top-[3px] left-[3px] w-[16px] h-[16px] rounded-full bg-white shadow transition-transform ${
                        esCompartit ? "translate-x-[18px]" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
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
                      Qualsevol persona amb l&apos;enllaç pot accedir, sense necessitat de compte.
                      {isFolder && <span className="block mt-1 text-purple-600/80">Inclou tot el contingut de la carpeta.</span>}
                    </p>
                  </div>
                  <button
                    onClick={togglePublicShare}
                    disabled={saving}
                    className={`relative w-[40px] h-[22px] rounded-full transition-colors shrink-0 ${
                      publicShare ? "bg-brand" : "bg-border"
                    } disabled:opacity-50`}
                  >
                    <span
                      className={`absolute top-[3px] left-[3px] w-[16px] h-[16px] rounded-full bg-white shadow transition-transform ${
                        publicShare ? "translate-x-[18px]" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {/* Link + expiry row */}
                {publicShare?.token && (
                  <div className="ml-[48px] space-y-6">
                    {/* URL row */}
                    <div className="flex items-center gap-8 px-10 py-8 bg-background border border-border rounded-small">
                      <p className="flex-1 text-[11px] text-text-tertiary truncate font-mono">
                        {`${window.location.origin}/share/${publicShare.token}`}
                      </p>
                      <button
                        onClick={copyPublicLink}
                        className="shrink-0 flex items-center gap-4 px-8 py-4 rounded-[4px] bg-brand text-white text-[11px] font-medium hover:bg-brand/90 transition-colors"
                        title="Copiar enllaç"
                      >
                        {copiedToken ? (
                          <><Check size={11} /> Copiat</>
                        ) : (
                          <><Copy size={11} /> Copiar</>
                        )}
                      </button>
                    </div>

                    {/* Expiry row */}
                    <div ref={expiryPickerRef} className="relative">
                      <button
                        onClick={() => setShowExpiryPicker((p) => !p)}
                        className="flex items-center gap-6 px-10 py-6 rounded-small border border-border bg-background hover:border-brand/40 transition-colors text-[11px] text-text-secondary"
                      >
                        <Clock size={11} className="text-text-tertiary" />
                        {formatExpiry(publicShare.expiresAt)}
                        <ChevronDown size={10} className={`text-text-tertiary transition-transform ${showExpiryPicker ? "rotate-180" : ""}`} />
                      </button>

                      {showExpiryPicker && (
                        <div className="absolute top-full mt-4 left-0 bg-surface border border-border rounded-small shadow-card z-10 overflow-hidden min-w-[160px]">
                          {EXPIRY_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              onClick={() => updateExpiry(opt.id)}
                              className={`w-full flex items-center gap-8 px-12 py-8 text-[12px] hover:bg-background transition-colors text-left ${
                                expiryId === opt.id ? "text-brand font-medium" : "text-text-secondary"
                              }`}
                            >
                              {expiryId === opt.id && <Check size={11} className="text-brand shrink-0" />}
                              {expiryId !== opt.id && <span className="w-[11px] shrink-0" />}
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Expiry default hint (when no public share yet) */}
                {!publicShare && expiryId !== "never" && (
                  <div className="ml-[48px] flex items-center gap-6 text-[11px] text-text-tertiary">
                    <Clock size={11} />
                    <span>S&apos;aplicarà caducitat de <strong>{expiryId} dies</strong> (per defecte)</span>
                  </div>
                )}
              </div>

              <div className="h-px bg-border" />

              {/* ─── Usuaris específics ─── */}
              <div className="space-y-10">
                <div className="flex items-center gap-8">
                  <Users size={14} className="text-text-tertiary" />
                  <p className="text-[12px] font-medium text-text-secondary">Compartir amb usuaris de Clio</p>
                </div>

                {/* Search input */}
                <div className="relative">
                  <input
                    ref={searchRef}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cerca per nom o email..."
                    className="w-full px-10 py-8 bg-background border border-border rounded-small text-[12px] outline-none focus:border-brand pr-28"
                  />
                  <Plus size={13} className="absolute right-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
                </div>

                {/* Search dropdown */}
                {(searchQuery.trim() && (searching || filteredResults.length > 0)) && (
                  <div className="border border-border rounded-small overflow-hidden bg-surface shadow-card">
                    {searching ? (
                      <div className="flex items-center gap-8 px-12 py-8">
                        <Loader2 size={12} className="animate-spin text-text-tertiary" />
                        <span className="text-[12px] text-text-tertiary">Cercant...</span>
                      </div>
                    ) : filteredResults.length === 0 ? (
                      <p className="px-12 py-8 text-[12px] text-text-tertiary">Cap resultat</p>
                    ) : (
                      filteredResults.map((u) => (
                        <button
                          key={u.id}
                          onClick={() => addUserShare(u)}
                          className="w-full flex items-center gap-10 px-12 py-8 hover:bg-background transition-colors text-left"
                        >
                          <div className="w-[28px] h-[28px] rounded-full bg-brand/10 text-brand flex items-center justify-center text-[11px] font-semibold shrink-0">
                            {(u.name ?? u.email)[0].toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-[12px] font-medium text-text-primary truncate">{u.name ?? "(sense nom)"}</p>
                            <p className="text-[11px] text-text-tertiary truncate">{u.email}</p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Current user shares */}
                {userShares.length > 0 && (
                  <div className="space-y-4">
                    {userShares.map((s) => (
                      <div key={s.id} className="flex items-center gap-10 px-4 py-4">
                        <div className="w-[28px] h-[28px] rounded-full bg-brand/10 text-brand flex items-center justify-center text-[11px] font-semibold shrink-0">
                          {(s.user?.name ?? s.user?.email ?? "?")[0].toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[12px] font-medium text-text-primary truncate">{s.user?.name ?? "(sense nom)"}</p>
                          <p className="text-[11px] text-text-tertiary truncate">{s.user?.email}</p>
                        </div>
                        <button
                          onClick={() => removeShare(s.id)}
                          disabled={saving}
                          className="text-text-tertiary hover:text-red-500 transition-colors shrink-0 disabled:opacity-50"
                          title="Eliminar accés"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {userShares.length === 0 && !searchQuery.trim() && (
                  <p className="text-[11px] text-text-tertiary italic">Sense usuaris específics</p>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-20 py-12 border-t border-border shrink-0 flex items-center gap-8">
          <button
            onClick={onClose}
            className="flex-1 py-8 text-[13px] font-medium text-text-secondary border border-border rounded-small hover:bg-background transition-colors"
          >
            Tancar
          </button>
          <button
            onClick={() => { onClose(); router.push("/arxius/configuracio"); }}
            className="flex items-center gap-6 px-12 py-8 text-[12px] text-text-tertiary border border-border rounded-small hover:bg-background hover:text-text-secondary transition-colors"
            title="Configuració de compartició"
          >
            <Settings size={13} />
            Configuració
          </button>
        </div>
      </div>
    </div>
  );
}
