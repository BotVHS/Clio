"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { HardDrive, Files, Folder, TrendingUp, Clock, ArrowLeft } from "lucide-react";

interface DriveStats {
  totalFiles: number;
  totalFolders: number;
  usedBytes: number;
  limitBytes: number;
  byType: { mimetype: string; count: number; totalBytes: number }[];
  biggestFiles: { id: string; nom: string; mida: number; mimetype: string }[];
  recentActivity: number;
}

function fmt(bytes: number): string {
  if (!isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1073741824).toFixed(2)} GB`;
}

function StatCardSkeleton() {
  return (
    <div className="bg-surface border border-border rounded-card p-16 animate-pulse">
      <div className="flex items-center justify-between mb-12">
        <div className="h-[12px] w-[80px] bg-border rounded" />
        <div className="h-[28px] w-[28px] bg-border rounded-small" />
      </div>
      <div className="h-[28px] w-[60px] bg-border rounded mb-4" />
      <div className="h-[10px] w-[100px] bg-border rounded" />
    </div>
  );
}

export default function EstadistiquesPage() {
  const [stats, setStats] = useState<DriveStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/drive/stats", { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Error carregant estadístiques");
        return res.json();
      })
      .then((data: DriveStats) => setStats({
        ...data,
        byType: Array.isArray(data.byType) ? data.byType : [],
        biggestFiles: Array.isArray(data.biggestFiles) ? data.biggestFiles : [],
      }))
      .catch((err) => { if (err?.name !== "AbortError") setError(err.message); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, []);

  // Quota 0 = sense límit: evita divisió per zero (NaN/Infinity)
  const hasLimit = !!stats && stats.limitBytes > 0;
  const usedPct = stats && hasLimit ? Math.max(0, Math.min(100, (stats.usedBytes / stats.limitBytes) * 100)) : 0;
  const freeBytes = stats && hasLimit ? Math.max(0, stats.limitBytes - stats.usedBytes) : 0;
  // Les barres es basen en el recompte (mateix criteri que l'ordenació de l'API i el número mostrat)
  const maxTypeCount = stats ? Math.max(0, ...stats.byType.map((x) => x.count || 0)) : 0;

  return (
    <div className="flex-1 overflow-auto px-16 py-16 md:px-24 md:py-20">
      <div className="max-w-[860px] mx-auto space-y-20">
        {/* Header */}
        <div>
          <Link href="/arxius" className="inline-flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary transition-colors mb-12">
            <ArrowLeft size={14} /> Tornar als arxius
          </Link>
          <h1 className="text-[18px] font-semibold text-text-primary">Estadístiques</h1>
          <p className="text-[12px] text-text-tertiary mt-2">Resum del teu espai d&apos;emmagatzematge</p>
        </div>

        {error && (
          <div className="p-12 bg-red-50 border border-red-200 rounded-card text-[13px] text-red-600">
            {error}
          </div>
        )}

        {/* Stat cards grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-12">
          {loading ? (
            <>
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </>
          ) : stats ? (
            <>
              {/* Total fitxers */}
              <div className="bg-surface border border-border rounded-card p-16">
                <div className="flex items-center justify-between mb-10">
                  <span className="text-[11px] font-medium text-text-tertiary uppercase tracking-[0.7px]">Fitxers</span>
                  <div className="p-6 bg-blue-500/10 rounded-small">
                    <Files size={14} className="text-blue-500" />
                  </div>
                </div>
                <p className="text-[26px] font-semibold text-text-primary leading-none">{stats.totalFiles.toLocaleString("ca")}</p>
                <p className="text-[11px] text-text-tertiary mt-4">fitxers totals</p>
              </div>

              {/* Total carpetes */}
              <div className="bg-surface border border-border rounded-card p-16">
                <div className="flex items-center justify-between mb-10">
                  <span className="text-[11px] font-medium text-text-tertiary uppercase tracking-[0.7px]">Carpetes</span>
                  <div className="p-6 bg-amber-500/10 rounded-small">
                    <Folder size={14} className="text-amber-500" />
                  </div>
                </div>
                <p className="text-[26px] font-semibold text-text-primary leading-none">{stats.totalFolders.toLocaleString("ca")}</p>
                <p className="text-[11px] text-text-tertiary mt-4">carpetes totals</p>
              </div>

              {/* Activitat recent */}
              <div className="bg-surface border border-border rounded-card p-16">
                <div className="flex items-center justify-between mb-10">
                  <span className="text-[11px] font-medium text-text-tertiary uppercase tracking-[0.7px]">Recent</span>
                  <div className="p-6 bg-green-500/10 rounded-small">
                    <Clock size={14} className="text-green-500" />
                  </div>
                </div>
                <p className="text-[26px] font-semibold text-text-primary leading-none">{stats.recentActivity.toLocaleString("ca")}</p>
                <p className="text-[11px] text-text-tertiary mt-4">modificats (7 dies)</p>
              </div>

              {/* Tendència (byType total count) */}
              <div className="bg-surface border border-border rounded-card p-16">
                <div className="flex items-center justify-between mb-10">
                  <span className="text-[11px] font-medium text-text-tertiary uppercase tracking-[0.7px]">Tipus</span>
                  <div className="p-6 bg-purple-500/10 rounded-small">
                    <TrendingUp size={14} className="text-purple-500" />
                  </div>
                </div>
                <p className="text-[26px] font-semibold text-text-primary leading-none">{stats.byType.length}</p>
                <p className="text-[11px] text-text-tertiary mt-4">tipus MIME</p>
              </div>
            </>
          ) : null}
        </div>

        {/* Espai usat */}
        {loading ? (
          <div className="bg-surface border border-border rounded-card p-16 animate-pulse">
            <div className="h-[12px] w-[120px] bg-border rounded mb-12" />
            <div className="h-[8px] w-full bg-border rounded-full mb-8" />
            <div className="h-[10px] w-[160px] bg-border rounded" />
          </div>
        ) : stats ? (
          <div className="bg-surface border border-border rounded-card p-16">
            <div className="flex items-center justify-between mb-12">
              <div className="flex items-center gap-8">
                <div className="p-6 bg-brand/10 rounded-small">
                  <HardDrive size={14} className="text-brand" />
                </div>
                <span className="text-[13px] font-medium text-text-primary">Espai usat</span>
              </div>
              <span className="text-[12px] text-text-tertiary">{fmt(stats.usedBytes)} / {hasLimit ? fmt(stats.limitBytes) : "Il·limitat"}</span>
            </div>
            {/* Progress bar */}
            <div className="h-[8px] bg-background rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${usedPct > 85 ? "bg-red-500" : usedPct > 60 ? "bg-amber-500" : "bg-brand"}`}
                style={{ width: `${usedPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between mt-8">
              <span className="text-[11px] text-text-tertiary">{hasLimit ? `${usedPct.toFixed(1)}% utilitzat` : "Sense límit de quota"}</span>
              {hasLimit && <span className="text-[11px] text-text-tertiary">{fmt(freeBytes)} lliure</span>}
            </div>
          </div>
        ) : null}

        {/* Bottom two columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-16">
          {/* Top 10 per tipus — bar chart */}
          <div className="bg-surface border border-border rounded-card p-16">
            <h2 className="text-[13px] font-semibold text-text-primary mb-14">Top 10 per tipus</h2>
            {loading ? (
              <div className="space-y-10">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-12 animate-pulse">
                    <div className="h-[10px] w-[80px] bg-border rounded shrink-0" />
                    <div className="flex-1 h-[6px] bg-border rounded-full" />
                    <div className="h-[10px] w-[30px] bg-border rounded shrink-0" />
                  </div>
                ))}
              </div>
            ) : stats && stats.byType.length > 0 ? (
              <div className="space-y-10">
                {stats.byType.slice(0, 10).map((t) => {
                  const pct = maxTypeCount > 0 ? (t.count / maxTypeCount) * 100 : 0;
                  const label = t.mimetype?.split("/")[1] ?? t.mimetype ?? "desconegut";
                  return (
                    <div key={t.mimetype} className="flex items-center gap-12">
                      <span className="text-[11px] text-text-tertiary w-[80px] shrink-0 truncate" title={t.mimetype}>{label}</span>
                      <div className="flex-1 h-[6px] bg-background rounded-full overflow-hidden">
                        <div className="h-full bg-brand rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-[11px] text-text-tertiary w-[40px] text-right shrink-0" title={fmt(t.totalBytes)}>{t.count}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[12px] text-text-tertiary italic">Sense dades</p>
            )}
          </div>

          {/* Fitxers més grans */}
          <div className="bg-surface border border-border rounded-card p-16">
            <h2 className="text-[13px] font-semibold text-text-primary mb-14">Fitxers més grans</h2>
            {loading ? (
              <div className="space-y-10">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center justify-between gap-8 animate-pulse">
                    <div className="h-[12px] flex-1 bg-border rounded" />
                    <div className="h-[12px] w-[60px] bg-border rounded shrink-0" />
                  </div>
                ))}
              </div>
            ) : stats && stats.biggestFiles.length > 0 ? (
              <div className="space-y-6">
                {stats.biggestFiles.map((f, idx) => (
                  <button
                    key={f.id}
                    onClick={() => window.open("/api/drive/download/" + f.id)}
                    className="w-full flex items-center justify-between gap-8 px-10 py-8 rounded-small hover:bg-background transition-colors text-left group"
                  >
                    <div className="flex items-center gap-8 min-w-0">
                      <span className="text-[10px] text-text-tertiary w-[14px] shrink-0">{idx + 1}</span>
                      <span className="text-[12px] text-text-secondary group-hover:text-text-primary truncate transition-colors">{f.nom}</span>
                    </div>
                    <span className="text-[11px] text-text-tertiary shrink-0">{fmt(f.mida)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-text-tertiary italic">Sense fitxers</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
