"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Copy, RefreshCw, Trash2, Check, Folder, User, Calendar, Fingerprint, Globe } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { DriveTypeTile } from "@/components/drive/DriveIcon";
import { formatBytes } from "@/lib/drive-file-types";
import type { DuplicateGroup, DuplicateNode, DuplicatesResult } from "@/lib/drive-duplicats";

type ApiResult = DuplicatesResult & { isAdmin: boolean };

async function readError(res: Response, fallback: string): Promise<string> {
  const d = await res.json().catch(() => null);
  return (d && typeof d.error === "string" && d.error) || fallback;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

function GroupsSkeleton() {
  return (
    <div className="space-y-12" aria-hidden>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="bg-surface border border-border rounded-card p-16 space-y-12">
          <div className="flex items-center gap-12">
            <Skeleton className="w-[36px] h-[36px]" />
            <div className="flex-1 space-y-6">
              <Skeleton className="h-[12px] w-[45%]" />
              <Skeleton className="h-[10px] w-[25%]" />
            </div>
            <Skeleton className="h-[20px] w-[80px]" />
          </div>
          {Array.from({ length: 2 }).map((__, j) => (
            <div key={j} className="flex items-center gap-12 pl-48">
              <Skeleton className="h-[10px] flex-1 max-w-[320px]" />
              <Skeleton className="h-[28px] w-[120px]" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Ruta llegible d'una còpia ("Espai Comú / Actes / 2026") */
function rutaLabel(n: DuplicateNode): string {
  const root = n.esCompartit ? "Espai Comú" : "Arxius";
  return [root, ...n.ruta.map((r) => r.nom)].join(" / ");
}

function GroupCard({
  group,
  busy,
  onKeep,
}: {
  group: DuplicateGroup;
  busy: boolean;
  onKeep: (group: DuplicateGroup, keep: DuplicateNode) => void;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const first = group.nodes[0];
  const trashable = (keepId: string) => group.nodes.filter((n) => n.id !== keepId && n.canTrash).length;

  return (
    <section className="bg-surface border border-border rounded-card shadow-card overflow-hidden" aria-label={`Duplicats de ${first.nom}`}>
      <header className="flex items-center gap-12 px-16 py-12 border-b border-border bg-background/50">
        <DriveTypeTile tipus="FITXER" mimetype={first.mimetype} nom={first.nom} size={36} />
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-semibold text-text-primary truncate">{first.nom}</p>
          <p className="text-[12px] text-text-tertiary">
            {group.copies} còpies · {formatBytes(group.mida)} cadascuna
          </p>
        </div>
        <span className="shrink-0 inline-flex items-center px-8 py-3 rounded-pill bg-amber-50 text-amber-700 text-[12px] font-medium tabular-nums"
          title="Espai que s'alliberaria conservant-ne una sola còpia">
          {formatBytes(group.malbaratat)} malbaratats
        </span>
      </header>
      <ul className="divide-y divide-border/70">
        {group.nodes.map((n) => {
          const others = trashable(n.id);
          const blocked = group.nodes.length - 1 - others;
          const confirming = confirmId === n.id;
          return (
            <li key={n.id} className="flex flex-col sm:flex-row sm:items-center gap-8 sm:gap-12 px-16 py-10">
              <div className="flex-1 min-w-0 space-y-3">
                <Link href={`/arxius?obrir=${encodeURIComponent(n.id)}`}
                  className="block text-[13px] font-medium text-text-primary hover:text-brand truncate">
                  {n.nom}
                </Link>
                <div className="flex flex-wrap items-center gap-x-12 gap-y-2 text-[12px] text-text-tertiary">
                  <span className="inline-flex items-center gap-4 min-w-0 max-w-full">
                    {n.esCompartit ? <Globe size={12} aria-hidden className="shrink-0" /> : <Folder size={12} aria-hidden className="shrink-0" />}
                    <span className="truncate" title={rutaLabel(n)}>{rutaLabel(n)}</span>
                  </span>
                  <span className="inline-flex items-center gap-4">
                    <User size={12} aria-hidden /> {n.owner?.nom ?? "Espai Comú"}
                  </span>
                  <span className="inline-flex items-center gap-4">
                    <Calendar size={12} aria-hidden /> {formatDate(n.createdAt)}
                  </span>
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-6">
                {confirming ? (
                  <>
                    <span className="text-[12px] text-text-secondary">
                      {others} a la paperera{blocked > 0 ? ` · ${blocked} sense permís` : ""}
                    </span>
                    <Button size="sm" variant="danger" loading={busy} onClick={() => { setConfirmId(null); onKeep(group, n); }}>
                      <Trash2 size={13} aria-hidden /> Confirmar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmId(null)}>Cancel·lar</Button>
                  </>
                ) : (
                  <Button size="sm" variant="secondary" disabled={busy || others === 0}
                    title={others === 0 ? "No tens permís per enviar a la paperera cap de les altres còpies" : undefined}
                    onClick={() => setConfirmId(n.id)}>
                    <Check size={13} aria-hidden /> Conserva aquest, envia la resta a la paperera
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function DuplicatsPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [data, setData] = useState<ApiResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tots, setTots] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [busyHash, setBusyHash] = useState<string | null>(null);
  const [backfill, setBackfill] = useState<{ running: boolean; fets: number } | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/drive/duplicats${tots ? "?tots=1" : ""}`, { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(await readError(res, "No s'han pogut carregar els duplicats"));
        return res.json();
      })
      .then((d: ApiResult) => setData(d))
      .catch((err) => { if (err?.name !== "AbortError") setError(err.message || "Error carregant els duplicats"); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [tots, reloadKey]);

  const keep = useCallback(async (group: DuplicateGroup, kept: DuplicateNode) => {
    const targets = group.nodes.filter((n) => n.id !== kept.id && n.canTrash);
    if (!targets.length) return;
    setBusyHash(group.sha256);
    const okIds: string[] = [];
    for (const t of targets) {
      const res = await fetch(`/api/drive/nodes/${encodeURIComponent(t.id)}`, { method: "DELETE" }).catch(() => null);
      if (res?.ok) okIds.push(t.id);
    }
    setBusyHash(null);
    const failed = targets.length - okIds.length;
    if (okIds.length) toastSuccess(`${okIds.length} còpi${okIds.length === 1 ? "a enviada" : "es enviades"} a la paperera`);
    if (failed) toastError(`${failed} còpi${failed === 1 ? "a no s'ha" : "es no s'han"} pogut eliminar`);
    // Actualitza el grup localment (desapareix si només en queda una còpia)
    setData((prev) => {
      if (!prev) return prev;
      const grups = prev.grups
        .map((g) => {
          if (g.sha256 !== group.sha256) return g;
          const nodes = g.nodes.filter((n) => !okIds.includes(n.id));
          const w = BigInt(g.mida) * BigInt(Math.max(nodes.length - 1, 0));
          return { ...g, nodes, copies: nodes.length, malbaratat: w.toString() };
        })
        .filter((g) => g.nodes.length > 1);
      const freed = BigInt(group.mida) * BigInt(okIds.length);
      const total = BigInt(prev.totalMalbaratat) - freed;
      return { ...prev, grups, totalMalbaratat: (total > BigInt(0) ? total : BigInt(0)).toString() };
    });
  }, [toastSuccess, toastError]);

  const runBackfill = useCallback(async () => {
    setBackfill({ running: true, fets: 0 });
    let after: string | null = null;
    let fets = 0;
    try {
      for (let i = 0; i < 400; i++) {
        const res: Response = await fetch("/api/drive/duplicats/backfill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(after ? { after } : {}),
        });
        if (!res.ok) throw new Error(await readError(res, "Error calculant els hashes"));
        const d = (await res.json()) as { processats: number; seguent: string | null };
        fets += d.processats;
        setBackfill({ running: true, fets });
        if (!d.seguent) break;
        after = d.seguent;
      }
      toastSuccess(`Hash calculat per a ${fets} fitxer${fets === 1 ? "" : "s"}`);
      setReloadKey((k) => k + 1);
    } catch (err) {
      toastError((err as Error).message);
    } finally {
      setBackfill(null);
    }
  }, [toastSuccess, toastError]);

  const grups = data?.grups ?? [];

  return (
    <div className="flex-1 overflow-auto px-16 py-16 md:px-24 md:py-20">
      <div className="max-w-[960px] mx-auto space-y-20">
        <div>
          <Link href="/arxius" className="inline-flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary transition-colors mb-12">
            <ArrowLeft size={14} /> Tornar a Arxius
          </Link>
          <div className="flex items-start justify-between gap-12">
            <div>
              <h1 className="text-[18px] font-semibold text-text-primary">Fitxers duplicats</h1>
              <p className="text-[12px] text-text-tertiary mt-2">
                Fitxers amb exactament el mateix contingut, ordenats per l&apos;espai que ocupen de més
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setReloadKey((k) => k + 1)} disabled={loading} aria-label="Actualitzar">
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Actualitzar</span>
            </Button>
          </div>
        </div>

        {data && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-10 sm:gap-16 flex-wrap">
            {!loading && grups.length > 0 && (
              <p className="text-[13px] text-text-secondary">
                <strong className="text-text-primary">{grups.length}</strong> grup{grups.length === 1 ? "" : "s"} ·{" "}
                <strong className="text-text-primary">{formatBytes(data.totalMalbaratat)}</strong> recuperables
              </p>
            )}
            {data.isAdmin && (
              <label className="flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer sm:ml-auto">
                <input type="checkbox" checked={tots} onChange={(e) => setTots(e.target.checked)} />
                Tot el Drive (tots els usuaris)
              </label>
            )}
          </div>
        )}

        {data && data.senseHash > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-10 p-12 bg-brand-light/60 border border-brand/20 rounded-card text-[12px] text-text-secondary">
            <Fingerprint size={16} className="text-brand shrink-0" aria-hidden />
            <span className="flex-1">
              {data.senseHash} fitxer{data.senseHash === 1 ? "" : "s"} antic{data.senseHash === 1 ? "" : "s"} encara no
              {data.senseHash === 1 ? " té" : " tenen"} empremta de contingut i no es poden comparar.
              {!data.isAdmin && " Un administrador ho pot calcular."}
            </span>
            {data.isAdmin && (
              <Button size="sm" variant="secondary" loading={!!backfill?.running} onClick={runBackfill}>
                {backfill?.running ? `Calculant… (${backfill.fets})` : "Calcula-les ara"}
              </Button>
            )}
          </div>
        )}

        {error ? (
          <div className="p-12 bg-red-50 border border-red-200 rounded-card text-[13px] text-red-600 flex items-center justify-between gap-12">
            <span>{error}</span>
            <Button variant="danger" size="sm" onClick={() => setReloadKey((k) => k + 1)}>Reintentar</Button>
          </div>
        ) : loading ? (
          <GroupsSkeleton />
        ) : grups.length === 0 ? (
          <div className="bg-surface border border-border rounded-card p-32 text-center">
            <div className="inline-flex p-12 bg-brand-light rounded-card mb-12">
              <Copy size={20} className="text-brand" />
            </div>
            <p className="text-[14px] font-medium text-text-primary">No hi ha fitxers duplicats</p>
            <p className="text-[12px] text-text-tertiary mt-4">
              Cap dels fitxers que pots veure té el mateix contingut que un altre.
            </p>
          </div>
        ) : (
          <div className="space-y-12">
            {grups.map((g) => (
              <GroupCard key={g.sha256} group={g} busy={busyHash === g.sha256} onKeep={keep} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
