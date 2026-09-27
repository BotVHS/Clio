"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ArrowLeft, Link2, RefreshCw } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { ShareLinksList } from "@/components/drive/links/ShareLinksList";
import { ExpiryDialog, RevokeDialog } from "@/components/drive/links/ShareDialogs";
import { ShareStatsDialog } from "@/components/drive/links/ShareStatsDialog";
import type { ShareItem } from "@/components/drive/links/types";
import { copyText, readError } from "@/components/drive/links/types";

type TipusFilter = "ALL" | ShareItem["tipus"];
type EstatFilter = "ALL" | "ACTIVE" | "EXPIRED";

const TIPUS_OPTIONS: { id: TipusFilter; label: string }[] = [
  { id: "ALL", label: "Tots" },
  { id: "PUBLIC", label: "Enllaços públics" },
  { id: "USER", label: "Usuaris" },
  { id: "GRUP", label: "Grups" },
];

const ESTAT_OPTIONS: { id: EstatFilter; label: string }[] = [
  { id: "ALL", label: "Tots" },
  { id: "ACTIVE", label: "Actius" },
  { id: "EXPIRED", label: "Caducats" },
];

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`px-10 py-5 text-[12px] rounded-pill border transition-colors whitespace-nowrap ${
        active
          ? "bg-brand-light border-brand text-brand font-medium"
          : "bg-surface border-border text-text-secondary hover:text-text-primary"
      }`}
    >
      {children}
    </button>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-8">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="bg-surface border border-border rounded-card p-16 animate-pulse flex items-center gap-12">
          <div className="h-[28px] w-[28px] bg-border rounded-small" />
          <div className="flex-1 space-y-6">
            <div className="h-[12px] w-[40%] bg-border rounded" />
            <div className="h-[10px] w-[25%] bg-border rounded" />
          </div>
          <div className="h-[20px] w-[60px] bg-border rounded-pill" />
        </div>
      ))}
    </div>
  );
}

export default function EnllacosPage() {
  const { data: sessionData } = useSession();
  const isAdmin = sessionData?.user?.role === "ADMIN";
  const { success: toastSuccess, error: toastError } = useToast();

  const [items, setItems] = useState<ShareItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tipus, setTipus] = useState<TipusFilter>("ALL");
  const [estat, setEstat] = useState<EstatFilter>("ALL");
  const [showAll, setShowAll] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<ShareItem | null>(null);
  const [revoking, setRevoking] = useState<ShareItem | null>(null);
  const [stats, setStats] = useState<ShareItem | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/drive/shares${showAll ? "?all=1" : ""}`, { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(await readError(res, "Error carregant les comparticions"));
        return res.json();
      })
      .then((data: unknown) => setItems(Array.isArray(data) ? (data as ShareItem[]) : []))
      .catch((err) => { if (err?.name !== "AbortError") setError(err.message || "Error carregant les comparticions"); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [showAll, reloadKey]);

  const filtered = useMemo(
    () =>
      items.filter((s) => {
        if (tipus !== "ALL" && s.tipus !== tipus) return false;
        if (estat === "ACTIVE" && s.expired) return false;
        if (estat === "EXPIRED" && !s.expired) return false;
        return true;
      }),
    [items, tipus, estat]
  );

  const handleCopy = useCallback(async (s: ShareItem) => {
    if (!s.url) return;
    const ok = await copyText(`${window.location.origin}${s.url}`);
    if (ok) toastSuccess("Enllaç copiat");
    else toastError("No s'ha pogut copiar l'enllaç");
  }, [toastSuccess, toastError]);

  const saveExpiry = useCallback(async (s: ShareItem, expiresAt: string | null): Promise<boolean> => {
    try {
      const res = await fetch(`/api/drive/shares/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresAt }),
      });
      if (!res.ok) throw new Error(await readError(res, "No s'ha pogut canviar la caducitat"));
      const data = (await res.json()) as { expiresAt: string | null };
      setItems((prev) =>
        prev.map((x) => (x.id === s.id ? { ...x, expiresAt: data.expiresAt, expired: false } : x))
      );
      toastSuccess("Caducitat actualitzada");
      return true;
    } catch (err) {
      toastError((err as Error).message);
      return false;
    }
  }, [toastSuccess, toastError]);

  const revoke = useCallback(async (s: ShareItem): Promise<boolean> => {
    try {
      const res = await fetch(`/api/drive/shares/${s.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error(await readError(res, "No s'ha pogut revocar"));
      setItems((prev) => prev.filter((x) => x.id !== s.id));
      toastSuccess("Compartició revocada");
      return true;
    } catch (err) {
      toastError((err as Error).message);
      return false;
    }
  }, [toastSuccess, toastError]);

  const hasFilters = tipus !== "ALL" || estat !== "ALL";

  return (
    <div className="flex-1 overflow-auto px-16 py-16 md:px-24 md:py-20">
      <div className="max-w-[960px] mx-auto space-y-20">
        {/* Header */}
        <div>
          <Link href="/arxius" className="inline-flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary transition-colors mb-12">
            <ArrowLeft size={14} /> Tornar a Arxius
          </Link>
          <div className="flex items-start justify-between gap-12">
            <div>
              <h1 className="text-[18px] font-semibold text-text-primary">Enllaços i comparticions</h1>
              <p className="text-[12px] text-text-tertiary mt-2">
                Gestiona els enllaços públics i els elements que has compartit amb usuaris i grups
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              aria-label="Actualitzar"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Actualitzar</span>
            </Button>
          </div>
        </div>

        {/* Filtres */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-10 sm:gap-16 flex-wrap">
          <div className="flex items-center gap-6 overflow-x-auto -mx-16 px-16 sm:mx-0 sm:px-0">
            {TIPUS_OPTIONS.map((o) => (
              <Chip key={o.id} active={tipus === o.id} onClick={() => setTipus(o.id)}>{o.label}</Chip>
            ))}
          </div>
          <div className="flex items-center gap-6">
            {ESTAT_OPTIONS.map((o) => (
              <Chip key={o.id} active={estat === o.id} onClick={() => setEstat(o.id)}>{o.label}</Chip>
            ))}
          </div>
          {isAdmin && (
            <label className="flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer sm:ml-auto">
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
              Tots els usuaris
            </label>
          )}
        </div>

        {error ? (
          <div className="p-12 bg-red-50 border border-red-200 rounded-card text-[13px] text-red-600 flex items-center justify-between gap-12">
            <span>{error}</span>
            <Button variant="danger" size="sm" onClick={() => setReloadKey((k) => k + 1)}>Reintentar</Button>
          </div>
        ) : loading ? (
          <ListSkeleton />
        ) : filtered.length === 0 ? (
          <div className="bg-surface border border-border rounded-card p-32 text-center">
            <div className="inline-flex p-12 bg-brand-light rounded-card mb-12">
              <Link2 size={20} className="text-brand" />
            </div>
            <p className="text-[14px] font-medium text-text-primary">
              {hasFilters && items.length > 0 ? "Cap compartició coincideix amb els filtres" : "Encara no has compartit res"}
            </p>
            <p className="text-[12px] text-text-tertiary mt-4">
              {hasFilters && items.length > 0
                ? "Prova de canviar o treure els filtres."
                : "Comparteix un fitxer o una carpeta des d'Arxius i apareixerà aquí."}
            </p>
            {hasFilters && items.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                className="mt-12"
                onClick={() => { setTipus("ALL"); setEstat("ALL"); }}
              >
                Treure filtres
              </Button>
            )}
          </div>
        ) : (
          <>
            <p className="text-[12px] text-text-tertiary">
              {filtered.length.toLocaleString("ca")} {filtered.length === 1 ? "compartició" : "comparticions"}
            </p>
            <ShareLinksList
              items={filtered}
              showOwner={showAll}
              onCopy={handleCopy}
              onEditExpiry={setEditing}
              onRevoke={setRevoking}
              onStats={setStats}
            />
          </>
        )}
      </div>

      {editing && (
        <ExpiryDialog
          share={editing}
          onClose={() => setEditing(null)}
          onSave={(v) => saveExpiry(editing, v)}
        />
      )}
      {revoking && (
        <RevokeDialog
          share={revoking}
          onClose={() => setRevoking(null)}
          onConfirm={() => revoke(revoking)}
        />
      )}
      {stats && <ShareStatsDialog share={stats} onClose={() => setStats(null)} />}
    </div>
  );
}
