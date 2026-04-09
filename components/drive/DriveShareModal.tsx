"use client";

import { useState, useEffect, useRef } from "react";
import { X, Globe, Link2, Users, Check, Plus, Trash2, Copy, Loader2 } from "lucide-react";

interface ShareUser {
  id: string;
  name: string | null;
  email: string;
}

interface ShareEntry {
  id: string;
  tipus: "PUBLIC" | "USER";
  token?: string | null;
  user?: { id: string; name: string | null; email: string } | null;
}

interface DriveShareModalProps {
  nodeId: string;
  nodeName: string;
  onClose: () => void;
}

export function DriveShareModal({ nodeId, nodeName, onClose }: DriveShareModalProps) {
  const [loading, setLoading] = useState(true);
  const [esCompartit, setEsCompartit] = useState(false);
  const [shares, setShares] = useState<ShareEntry[]>([]);
  const [copiedToken, setCopiedToken] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ShareUser[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  // Load share state
  useEffect(() => {
    fetch(`/api/drive/nodes/${nodeId}/share`)
      .then((r) => r.json())
      .then((d) => {
        setEsCompartit(d.esCompartit ?? false);
        setShares(d.shares ?? []);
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
        const res = await fetch(`/api/drive/nodes/${nodeId}/share`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tipus: "PUBLIC" }),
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
  // Filter out already-shared users from search results
  const filteredResults = searchResults.filter(
    (u) => !userShares.some((s) => s.user?.id === u.id)
  );

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-16">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-surface border border-border rounded-card shadow-2xl w-full max-w-[420px] flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-20 py-14 border-b border-border shrink-0">
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-text-primary">Compartir</h2>
            <p className="text-[11px] text-text-tertiary truncate mt-1">{nodeName}</p>
          </div>
          <button onClick={onClose} className="text-text-tertiary hover:text-text-primary transition-colors ml-12 shrink-0">
            <X size={16} />
          </button>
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

                {publicShare?.token && (
                  <div className="ml-[48px] flex items-center gap-8 px-10 py-8 bg-background border border-border rounded-small">
                    <p className="flex-1 text-[11px] text-text-tertiary truncate font-mono">
                      {`${window.location.origin}/share/${publicShare.token}`}
                    </p>
                    <button
                      onClick={copyPublicLink}
                      className="shrink-0 text-text-tertiary hover:text-brand transition-colors"
                      title="Copiar enllaç"
                    >
                      {copiedToken ? <Check size={13} className="text-green-500" /> : <Copy size={13} />}
                    </button>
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
        <div className="px-20 py-12 border-t border-border shrink-0">
          <button
            onClick={onClose}
            className="w-full py-8 text-[13px] font-medium text-text-secondary border border-border rounded-small hover:bg-background transition-colors"
          >
            Tancar
          </button>
        </div>
      </div>
    </div>
  );
}
