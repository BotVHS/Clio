"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  HardDrive, Files, Folder, Clock, ArrowLeft, Shapes, History, Trash2,
  Download, AlertTriangle, RefreshCw, ChevronRight, Loader2, FileQuestion,
} from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { DriveIcon } from "@/components/drive/DriveIcon";
import {
  buildStorageSegments, normalizeDriveStats, SegmentedStorageBar, usageLevel, type DriveStatsResponse,
} from "@/components/drive/DriveQuotaBar";
import { DriveSheet, EmptyState, btn, inputClass } from "@/components/drive/preview/ui";
import { formatBytes, shortTypeLabel } from "@/lib/drive-file-types";

function fmt(bytes: number): string {
  if (!isFinite(bytes) || bytes <= 0) return "0 B";
  return formatBytes(Math.round(bytes));
}

function typeLabel(mime: string): string {
  const m = (mime || "").toLowerCase();
  if (m === "application/pdf") return "PDF";
  if (m.includes("wordprocessingml") || m === "application/msword") return "Word";
  if (m.includes("spreadsheetml") || m === "application/vnd.ms-excel") return "Excel";
  if (m.includes("presentationml") || m.includes("powerpoint")) return "PowerPoint";
  if (m === "text/plain") return "Text";
  if (m === "text/csv") return "CSV";
  if (m === "text/markdown") return "Markdown";
  return shortTypeLabel(mime, null) || "Desconegut";
}

// ─── Components locals ───────────────────────────────────────────────────────

function StatCard({ label, value, hint, icon, tint }: { label: string; value: ReactNode; hint: string; icon: ReactNode; tint: string }) {
  return (
    <div className="bg-surface border border-border rounded-card p-16 shadow-card">
      <div className="flex items-center justify-between mb-12">
        <span className="text-section-label uppercase text-text-tertiary">{label}</span>
        <span className={`w-[30px] h-[30px] rounded-full flex items-center justify-center ${tint}`}>{icon}</span>
      </div>
      <p className="text-[26px] font-semibold text-text-primary leading-none tabular-nums">{value}</p>
      <p className="text-[12px] text-text-secondary mt-6">{hint}</p>
    </div>
  );
}

function StatCardSkeleton() {
  return (
    <div className="bg-surface border border-border rounded-card p-16 shadow-card" aria-hidden="true">
      <div className="flex items-center justify-between mb-12">
        <Skeleton className="h-[11px] w-[70px]" />
        <Skeleton className="h-[30px] w-[30px] rounded-full" />
      </div>
      <Skeleton className="h-[26px] w-[64px] mb-8" />
      <Skeleton className="h-[11px] w-[100px]" />
    </div>
  );
}

function Panel({ title, icon, action, children }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-surface border border-border rounded-card shadow-card">
      <header className="flex items-center justify-between gap-12 px-16 pt-14 pb-10">
        <h2 className="flex items-center gap-8 text-[14px] font-semibold text-text-primary">
          {icon}
          {title}
        </h2>
        {action}
      </header>
      <div className="px-16 pb-16">{children}</div>
    </section>
  );
}

// ─── Diàleg de purga ─────────────────────────────────────────────────────────

const PURGE_PRESETS = [30, 90, 180, 365];

function PurgeVersionsDialog({ versions, onClose, onDone }: {
  versions?: { count: number; bytes: number };
  onClose: () => void;
  onDone: (r: { deleted: number; freedBytes: number }) => void;
}) {
  const [days, setDays] = useState("90");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(days);
  const valid = Number.isInteger(n) && n >= 1 && n <= 36500;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !running) { e.stopImmediatePropagation(); onClose(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, running]);

  async function run() {
    if (!valid || running) return;
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/drive/versions/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ olderThanDays: n }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (data && typeof data.error === "string" && data.error) ||
          (res.status === 404 ? "Aquesta acció encara no està disponible." : `Error ${res.status}`)
        );
        return;
      }
      onDone({ deleted: Number(data?.deleted) || 0, freedBytes: Number(data?.freedBytes) || 0 });
    } catch {
      setError("Error de connexió");
    } finally {
      setRunning(false);
    }
  }

  return (
    <DriveSheet
      onClose={onClose}
      locked={running}
      mobile="bottom"
      widthClass="sm:max-w-[420px]"
      icon={<History size={17} />}
      title="Purgar versions antigues"
      subtitle={versions ? `${versions.count.toLocaleString("ca")} versions · ${fmt(versions.bytes)}` : undefined}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8">
          <button type="button" onClick={onClose} disabled={running} className={btn.secondary}>Cancel·lar</button>
          <button type="button" onClick={run} disabled={!valid || running} className={btn.danger}>
            {running ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            {running ? "Purgant…" : "Purgar versions"}
          </button>
        </div>
      }
    >
      <form className="px-16 sm:px-20 py-16 space-y-14" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <p className="text-[13px] text-text-secondary leading-relaxed">
          S&apos;eliminaran definitivament les versions anteriors dels teus fitxers creades fa més dels dies indicats.
          Els fitxers actuals no es modifiquen.
        </p>
        <div className="space-y-6">
          <label htmlFor="purge-days" className="text-section-label uppercase text-text-tertiary block">
            Més antigues de
          </label>
          <div className="flex items-center gap-8">
            <input
              id="purge-days"
              data-autofocus
              type="number"
              inputMode="numeric"
              min={1}
              max={36500}
              step={1}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              aria-invalid={!valid}
              aria-describedby="purge-days-hint"
              className={`${inputClass} w-[110px] tabular-nums`}
            />
            <span className="text-[13px] text-text-secondary">dies</span>
          </div>
          <div className="flex flex-wrap gap-6 pt-2" role="group" aria-label="Valors ràpids">
            {PURGE_PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setDays(String(p))}
                aria-pressed={n === p}
                className={`min-h-[32px] px-10 rounded-pill border text-[12px] font-medium transition-colors ${
                  n === p ? "border-brand bg-brand-light text-brand" : "border-border text-text-secondary hover:border-text-tertiary hover:text-text-primary"
                }`}
              >
                {p === 365 ? "1 any" : `${p} dies`}
              </button>
            ))}
          </div>
          <p id="purge-days-hint" className={`text-[11px] ${valid ? "text-text-tertiary" : "text-red-600"}`}>
            {valid ? "Mínim 1 dia." : "Introdueix un nombre enter d'1 o més dies."}
          </p>
        </div>
        <div className="flex items-start gap-8 px-12 py-10 bg-amber-50 border border-amber-100 rounded-small">
          <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-[1px]" />
          <p className="text-[12px] text-amber-800 leading-snug">Aquesta acció no es pot desfer.</p>
        </div>
        {error && (
          <p role="alert" className="px-12 py-8 text-[12px] text-red-700 bg-red-50 border border-red-100 rounded-small">{error}</p>
        )}
      </form>
    </DriveSheet>
  );
}

// ─── Pàgina ──────────────────────────────────────────────────────────────────

export default function EstadistiquesPage() {
  const { success: toastSuccess } = useToast();
  const [stats, setStats] = useState<DriveStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showPurge, setShowPurge] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    fetch("/api/drive/stats", { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("No s'han pogut carregar les estadístiques");
        const data = normalizeDriveStats(await res.json());
        if (!data) throw new Error("Resposta invàlida del servidor");
        setStats(data);
      })
      .catch((err) => { if (err?.name !== "AbortError") setError(err.message || "Error de connexió"); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [reloadKey]);

  // Quota 0 = sense límit: evita divisió per zero (NaN/Infinity)
  const hasLimit = !!stats && stats.limitBytes > 0;
  const usedPct = stats && hasLimit ? Math.max(0, Math.min(100, (stats.usedBytes / stats.limitBytes) * 100)) : 0;
  const freeBytes = stats && hasLimit ? Math.max(0, stats.limitBytes - stats.usedBytes) : 0;
  const level = hasLimit ? usageLevel(usedPct) : "ok";
  const segments = stats ? buildStorageSegments(stats) : [];
  // Les barres es basen en el recompte (mateix criteri que l'ordenació de l'API i el número mostrat)
  const maxTypeCount = stats ? Math.max(0, ...stats.byType.map((x) => x.count || 0)) : 0;

  return (
    <div className="flex-1 overflow-auto px-16 py-16 md:px-24 md:py-24">
      <div className="max-w-[920px] mx-auto space-y-20">
        {/* Header */}
        <div className="flex flex-col gap-12 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Link
              href="/arxius"
              className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary transition-colors mb-6 rounded-small"
            >
              <ArrowLeft size={14} /> Tornar als arxius
            </Link>
            <h1 className="text-page-title text-text-primary">Estadístiques</h1>
            <p className="text-[13px] text-text-secondary mt-4">Resum del teu espai d&apos;emmagatzematge</p>
          </div>
          {stats && !loading && (
            <button type="button" onClick={reload} className={`${btn.secondary} self-start sm:self-auto`}>
              <RefreshCw size={14} /> Actualitzar
            </button>
          )}
        </div>

        {error && !loading ? (
          <div className="bg-surface border border-border rounded-card shadow-card">
            <EmptyState
              tone="error"
              icon={<AlertTriangle size={24} />}
              title="No s'han pogut carregar les estadístiques"
              description={error}
              action={<button type="button" onClick={reload} className={btn.primary}><RefreshCw size={14} /> Tornar-ho a provar</button>}
            />
          </div>
        ) : (
          <>
            {/* Espai usat */}
            {loading || !stats ? (
              <div className="bg-surface border border-border rounded-card p-20 shadow-card space-y-14" aria-hidden="true">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-[14px] w-[120px]" />
                  <Skeleton className="h-[14px] w-[90px]" />
                </div>
                <Skeleton className="h-[32px] w-[160px]" />
                <Skeleton className="h-[10px] w-full rounded-full" />
                <div className="flex gap-16">
                  {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[12px] w-[80px]" />)}
                </div>
              </div>
            ) : (
              <section className="bg-surface border border-border rounded-card p-20 shadow-card" aria-labelledby="stats-storage-title">
                <div className="flex flex-wrap items-start justify-between gap-12 mb-14">
                  <div className="flex items-center gap-10">
                    <span className="w-[36px] h-[36px] rounded-full bg-brand-light flex items-center justify-center">
                      <HardDrive size={17} className="text-brand" />
                    </span>
                    <div>
                      <h2 id="stats-storage-title" className="text-[14px] font-semibold text-text-primary">Espai usat</h2>
                      <p className="text-[12px] text-text-secondary">
                        {hasLimit ? `${fmt(freeBytes)} lliures` : "Sense límit de quota"}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[24px] font-semibold text-text-primary leading-none tabular-nums">{fmt(stats.usedBytes)}</p>
                    <p className="text-[12px] text-text-secondary mt-4 tabular-nums">
                      {hasLimit ? <>de {fmt(stats.limitBytes)} · <span className={level === "critical" ? "text-red-700 font-semibold" : level === "warn" ? "text-amber-800 font-semibold" : ""}>{usedPct.toFixed(1)}%</span></> : "Il·limitat"}
                    </p>
                  </div>
                </div>

                <SegmentedStorageBar segments={segments} usedBytes={stats.usedBytes} limitBytes={stats.limitBytes} height={10} />

                {segments.length > 0 && (
                  <ul className="grid grid-cols-2 sm:flex sm:flex-wrap gap-x-20 gap-y-8 mt-14">
                    {segments.map((s) => (
                      <li key={s.id} className="flex items-center gap-8 min-w-0">
                        <span className="w-[10px] h-[10px] rounded-[3px] shrink-0" style={{ background: s.color }} />
                        <span className="text-[12px] text-text-secondary truncate">{s.label}</span>
                        <span className="text-[12px] font-medium text-text-primary tabular-nums">{fmt(s.bytes)}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {level !== "ok" && (
                  <div
                    role="status"
                    className={`flex items-start gap-8 mt-14 px-12 py-10 rounded-small border ${
                      level === "critical" ? "bg-red-50 border-red-100 text-red-800" : "bg-amber-50 border-amber-100 text-amber-800"
                    }`}
                  >
                    <AlertTriangle size={14} className="shrink-0 mt-[1px]" />
                    <p className="text-[12px] leading-snug">
                      {level === "critical"
                        ? "Has arribat pràcticament al límit. No podràs pujar més fitxers fins que alliberis espai."
                        : "Estàs utilitzant més del 80% de l'espai disponible."}
                      {(stats.trash?.bytes ?? 0) > 0 && ` Buidar la paperera alliberaria ${fmt(stats.trash!.bytes)}.`}
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* Stat cards grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-12">
              {loading || !stats ? (
                [0, 1, 2, 3].map((i) => <StatCardSkeleton key={i} />)
              ) : (
                <>
                  <StatCard label="Fitxers" value={stats.totalFiles.toLocaleString("ca")} hint="fitxers totals" icon={<Files size={15} className="text-blue-600" />} tint="bg-blue-50" />
                  <StatCard label="Carpetes" value={stats.totalFolders.toLocaleString("ca")} hint="carpetes totals" icon={<Folder size={15} className="text-amber-600" />} tint="bg-amber-50" />
                  <StatCard label="Recent" value={stats.recentActivity.toLocaleString("ca")} hint="modificats (7 dies)" icon={<Clock size={15} className="text-green-700" />} tint="bg-green-50" />
                  <StatCard label="Tipus" value={stats.byType.length} hint="formats diferents" icon={<Shapes size={15} className="text-purple-600" />} tint="bg-purple-50" />
                </>
              )}
            </div>

            {/* Versions i paperera (només si l'API ho retorna) */}
            {stats && !loading && (stats.versions || stats.trash) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                {stats.versions && (
                  <div className="bg-surface border border-border rounded-card p-16 shadow-card flex flex-col gap-12">
                    <div className="flex items-start gap-12">
                      <span className="w-[36px] h-[36px] rounded-full bg-brand-light flex items-center justify-center shrink-0">
                        <History size={17} className="text-brand" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-semibold text-text-primary">Versions anteriors</p>
                        <p className="text-[12px] text-text-secondary mt-2 tabular-nums">
                          {stats.versions.count.toLocaleString("ca")} versions · {fmt(stats.versions.bytes)}
                        </p>
                        <p className="text-[11px] text-text-tertiary mt-2">No compten a la quota, però ocupen espai al servidor.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPurge(true)}
                      disabled={stats.versions.count === 0}
                      className={`${btn.secondary} self-start`}
                    >
                      <Trash2 size={14} /> Purgar versions antigues
                    </button>
                  </div>
                )}
                {stats.trash && (
                  <div className="bg-surface border border-border rounded-card p-16 shadow-card flex items-start gap-12">
                    <span className="w-[36px] h-[36px] rounded-full bg-orange-50 flex items-center justify-center shrink-0">
                      <Trash2 size={17} className="text-orange-600" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-text-primary">Paperera</p>
                      <p className="text-[12px] text-text-secondary mt-2 tabular-nums">
                        {stats.trash.count.toLocaleString("ca")} element{stats.trash.count !== 1 ? "s" : ""} · {fmt(stats.trash.bytes)}
                      </p>
                      <p className="text-[11px] text-text-tertiary mt-2">
                        {stats.trash.count > 0 ? "Buida la paperera des de la vista Paperera per alliberar espai." : "La paperera és buida."}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Bottom two columns */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
              <Panel title="Per tipus de fitxer">
                {loading || !stats ? (
                  <div className="space-y-12" aria-hidden="true">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="flex items-center gap-12">
                        <Skeleton className="h-[12px] w-[80px] shrink-0" />
                        <Skeleton className="flex-1 h-[6px] rounded-full" />
                        <Skeleton className="h-[12px] w-[28px] shrink-0" />
                      </div>
                    ))}
                  </div>
                ) : stats.byType.length > 0 ? (
                  <ul className="space-y-10">
                    {stats.byType.slice(0, 10).map((t) => {
                      const pct = maxTypeCount > 0 ? (t.count / maxTypeCount) * 100 : 0;
                      return (
                        <li key={t.mimetype} className="flex items-center gap-10" title={`${t.mimetype} · ${fmt(t.totalBytes)}`}>
                          <DriveIcon tipus="FITXER" mimetype={t.mimetype} size={14} className="shrink-0" />
                          <span className="text-[12px] text-text-secondary w-[84px] shrink-0 truncate">{typeLabel(t.mimetype)}</span>
                          <div className="flex-1 h-[6px] bg-background rounded-full overflow-hidden">
                            <div className="h-full bg-brand rounded-full transition-[width] duration-500" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-[12px] font-medium text-text-primary w-[36px] text-right shrink-0 tabular-nums">{t.count}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <EmptyState compact icon={<FileQuestion size={20} />} title="Encara no hi ha fitxers" description="Quan pugis fitxers, aquí veuràs com es reparteixen per tipus." />
                )}
              </Panel>

              <Panel title="Fitxers més grans">
                {loading || !stats ? (
                  <div className="space-y-8" aria-hidden="true">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="flex items-center gap-10 py-6">
                        <Skeleton className="h-[28px] w-[28px] rounded-small shrink-0" />
                        <Skeleton className="h-[12px] flex-1" />
                        <Skeleton className="h-[12px] w-[54px] shrink-0" />
                      </div>
                    ))}
                  </div>
                ) : stats.biggestFiles.length > 0 ? (
                  <ol className="-mx-6 space-y-2">
                    {stats.biggestFiles.map((f) => {
                      const barPct = stats.biggestFiles[0].mida > 0 ? (f.mida / stats.biggestFiles[0].mida) * 100 : 0;
                      return (
                        <li key={f.id} className="flex items-center gap-4 group">
                          <Link
                            href={`/arxius?obrir=${encodeURIComponent(f.id)}`}
                            className="flex-1 min-w-0 flex items-center gap-10 px-6 py-6 min-h-[44px] rounded-small hover:bg-background transition-colors"
                            title={`Obrir ${f.nom}`}
                          >
                            <span className="w-[30px] h-[30px] rounded-small bg-background border border-border flex items-center justify-center shrink-0">
                              <DriveIcon tipus="FITXER" mimetype={f.mimetype} nom={f.nom} size={15} />
                            </span>
                            <span className="flex-1 min-w-0">
                              <span className="block text-[13px] text-text-primary truncate group-hover:text-brand transition-colors">{f.nom}</span>
                              <span className="block mt-4 h-[3px] bg-background rounded-full overflow-hidden">
                                <span className="block h-full bg-brand/40 rounded-full" style={{ width: `${barPct}%` }} />
                              </span>
                            </span>
                            <span className="text-[12px] font-medium text-text-secondary shrink-0 tabular-nums">{fmt(f.mida)}</span>
                            <ChevronRight size={14} className="text-text-tertiary shrink-0 hidden sm:block" />
                          </Link>
                          <a
                            href={`/api/drive/download/${f.id}`}
                            className={btn.icon}
                            aria-label={`Descarregar ${f.nom}`}
                            title="Descarregar"
                          >
                            <Download size={15} />
                          </a>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <EmptyState compact icon={<Files size={20} />} title="Sense fitxers" description="Encara no has pujat cap fitxer." />
                )}
              </Panel>
            </div>
          </>
        )}
      </div>

      {showPurge && (
        <PurgeVersionsDialog
          versions={stats?.versions}
          onClose={() => setShowPurge(false)}
          onDone={({ deleted, freedBytes }) => {
            setShowPurge(false);
            toastSuccess(
              deleted > 0
                ? `S'han eliminat ${deleted.toLocaleString("ca")} versions (${fmt(freedBytes)} alliberats)`
                : "No hi havia versions tan antigues per eliminar"
            );
            reload();
          }}
        />
      )}
    </div>
  );
}
