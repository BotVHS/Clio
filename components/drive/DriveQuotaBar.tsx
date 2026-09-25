"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatBytes } from "@/lib/drive-file-types";

/** Esdeveniment global que la pàgina d'arxius dispara després de pujar/eliminar/restaurar */
export const DRIVE_QUOTA_CHANGED_EVENT = "drive:quota-changed";

// ─── Forma de GET /api/drive/stats (versions/trash poden no existir) ─────────

export interface DriveStatsResponse {
  totalFiles: number;
  totalFolders: number;
  usedBytes: number;
  limitBytes: number;
  byType: { mimetype: string; count: number; totalBytes: number }[];
  biggestFiles: { id: string; nom: string; mida: number; mimetype: string }[];
  recentActivity: number;
  versions?: { count: number; bytes: number };
  trash?: { count: number; bytes: number };
}

/** Normalitza la resposta (arrays i números segurs). Retorna null si no és vàlida. */
export function normalizeDriveStats(d: unknown): DriveStatsResponse | null {
  if (!d || typeof d !== "object") return null;
  const s = d as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);
  const pair = (v: unknown) => {
    if (!v || typeof v !== "object") return undefined;
    const p = v as Record<string, unknown>;
    return { count: num(p.count), bytes: num(p.bytes) };
  };
  if (typeof s.usedBytes !== "number" && typeof s.totalFiles !== "number") return null;
  return {
    totalFiles: num(s.totalFiles),
    totalFolders: num(s.totalFolders),
    usedBytes: num(s.usedBytes),
    limitBytes: num(s.limitBytes),
    byType: Array.isArray(s.byType) ? (s.byType as DriveStatsResponse["byType"]) : [],
    biggestFiles: Array.isArray(s.biggestFiles) ? (s.biggestFiles as DriveStatsResponse["biggestFiles"]) : [],
    recentActivity: num(s.recentActivity),
    versions: pair(s.versions),
    trash: pair(s.trash),
  };
}

// ─── Categories d'emmagatzematge ─────────────────────────────────────────────

export type StorageCategoryId = "docs" | "images" | "media" | "other" | "trash";

export const STORAGE_CATEGORIES: Record<StorageCategoryId, { label: string; color: string }> = {
  docs:   { label: "Documents", color: "#0f4c81" },
  images: { label: "Imatges",   color: "#0d9488" },
  media:  { label: "Vídeo i àudio", color: "#7c3aed" },
  other:  { label: "Altres",    color: "#9AAABB" },
  trash:  { label: "Paperera",  color: "#e07a3f" },
};

export function categorizeMime(mime: string | null | undefined): Exclude<StorageCategoryId, "trash"> {
  const m = (mime ?? "").toLowerCase();
  if (m.startsWith("image/")) return "images";
  if (m.startsWith("video/") || m.startsWith("audio/")) return "media";
  if (
    m === "application/pdf" || m.startsWith("text/") || m.includes("word") || m.includes("document") ||
    m.includes("sheet") || m.includes("excel") || m.includes("presentation") || m.includes("powerpoint") ||
    m.includes("json") || m.includes("xml") || m.includes("rtf") || m.includes("csv")
  ) return "docs";
  return "other";
}

export interface StorageSegment { id: StorageCategoryId; label: string; color: string; bytes: number }

/**
 * Reparteix l'espai usat per categories. `byType` només porta els 10 tipus més
 * freqüents, així que la resta de l'espai actiu va a "Altres". Les versions no
 * compten a la quota (es mostren a part).
 */
export function buildStorageSegments(stats: DriveStatsResponse): StorageSegment[] {
  const acc: Record<StorageCategoryId, number> = { docs: 0, images: 0, media: 0, other: 0, trash: 0 };
  for (const t of stats.byType) acc[categorizeMime(t.mimetype)] += Math.max(0, t.totalBytes || 0);
  acc.trash = Math.max(0, stats.trash?.bytes ?? 0);
  const known = acc.docs + acc.images + acc.media + acc.other + acc.trash;
  const used = Math.max(0, stats.usedBytes);
  if (used > known) acc.other += used - known;
  // Si les parts superen l'espai comptabilitzat, s'escalen perquè la barra sumi `used`
  const total = acc.docs + acc.images + acc.media + acc.other + acc.trash;
  const scale = used > 0 && total > used ? used / total : 1;
  return (Object.keys(acc) as StorageCategoryId[])
    .map((id) => ({ id, ...STORAGE_CATEGORIES[id], bytes: acc[id] * scale }))
    .filter((s) => s.bytes > 0);
}

export function usageLevel(pct: number): "ok" | "warn" | "critical" {
  if (pct >= 95) return "critical";
  if (pct >= 80) return "warn";
  return "ok";
}

/** Barra segmentada reutilitzable (sidebar i pàgina d'estadístiques) */
export function SegmentedStorageBar({
  segments, limitBytes, usedBytes, height = 6, className = "",
}: { segments: StorageSegment[]; limitBytes: number; usedBytes: number; height?: number; className?: string }) {
  const hasLimit = limitBytes > 0;
  const base = hasLimit ? limitBytes : Math.max(usedBytes, 1);
  const pct = hasLimit ? Math.min(100, (usedBytes / limitBytes) * 100) : 0;
  const level = usageLevel(pct);
  return (
    <div
      className={`w-full flex overflow-hidden rounded-full gap-[2px] ${
        level === "critical" ? "bg-red-100" : level === "warn" ? "bg-amber-100" : "bg-border"
      } ${className}`}
      style={{ height }}
      role="progressbar"
      aria-label="Espai utilitzat"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-valuetext={hasLimit ? `${formatBytes(usedBytes) || "0 B"} de ${formatBytes(limitBytes)} (${Math.round(pct)}%)` : `${formatBytes(usedBytes) || "0 B"} utilitzats`}
    >
      {segments.map((s) => {
        const w = Math.min(100, (s.bytes / base) * 100);
        if (w <= 0) return null;
        return (
          <div
            key={s.id}
            title={`${s.label}: ${formatBytes(Math.round(s.bytes))}`}
            className="h-full transition-[width] duration-500 ease-out first:rounded-l-full last:rounded-r-full"
            style={{ width: `max(${w}%, 2px)`, background: s.color }}
          />
        );
      })}
    </div>
  );
}

// ─── Barra de quota (sidebar) ────────────────────────────────────────────────

interface LegacyQuota { usedGB: number; limitGB: number }

export function DriveQuotaBar() {
  const [stats, setStats] = useState<DriveStatsResponse | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const r = await fetch("/api/drive/stats", { signal });
      const d = r.ok ? normalizeDriveStats(await r.json()) : null;
      if (d) { setStats(d); setFailed(false); return; }
      // Fallback: endpoint lleuger de quota (sense desglossament per categoria)
      const q = await fetch("/api/drive/quota", { signal });
      const qd = q.ok ? ((await q.json()) as LegacyQuota) : null;
      if (qd && typeof qd.usedGB === "number" && typeof qd.limitGB === "number") {
        const used = qd.usedGB * 1_073_741_824;
        setStats({
          totalFiles: 0, totalFolders: 0, recentActivity: 0, byType: [], biggestFiles: [],
          usedBytes: used, limitBytes: qd.limitGB * 1_073_741_824,
        });
        setFailed(false);
      } else if (!signal?.aborted) {
        setFailed(true);
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") setFailed(true);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    const onChange = () => load();
    window.addEventListener(DRIVE_QUOTA_CHANGED_EVENT, onChange);
    return () => {
      ctrl.abort();
      window.removeEventListener(DRIVE_QUOTA_CHANGED_EVENT, onChange);
    };
  }, [load]);

  if (failed && !stats) return null;

  if (!stats) {
    return (
      <div className="px-12 pt-12 pb-16 space-y-8" aria-hidden="true">
        <Skeleton className="h-[10px] w-[90px]" />
        <Skeleton className="h-[6px] w-full rounded-full" />
        <Skeleton className="h-[10px] w-[120px]" />
      </div>
    );
  }

  // Quota 0 / sense límit → sense percentatge (evita divisió per zero / NaN)
  const unlimited = !(stats.limitBytes > 0);
  const rawPct = unlimited ? 0 : (stats.usedBytes / stats.limitBytes) * 100;
  const pct = isFinite(rawPct) ? Math.max(0, rawPct) : 0;
  const pctLabel = pct > 0 && pct < 1 ? "<1" : String(Math.round(pct));
  const level = unlimited ? "ok" : usageLevel(pct);
  const segments = buildStorageSegments(stats);
  const legend = segments.filter((s) => s.id !== "other" || segments.length <= 3).slice(0, 4);

  return (
    <div className="px-12 pt-12 pb-16">
      <div className="flex items-center justify-between mb-6">
        <Link
          href="/arxius/estadistiques"
          className="text-[10px] font-semibold text-text-tertiary uppercase tracking-[1px] hover:text-text-primary transition-colors rounded-[4px]"
          title="Veure estadístiques d'emmagatzematge"
        >
          Emmagatzematge
        </Link>
        {!unlimited && (
          <span
            className={`text-[10px] font-semibold tabular-nums px-6 py-[1px] rounded-pill ${
              level === "critical" ? "bg-red-50 text-red-700" : level === "warn" ? "bg-amber-50 text-amber-800" : "text-text-secondary"
            }`}
          >
            {pctLabel}%
          </span>
        )}
      </div>

      <SegmentedStorageBar segments={segments} usedBytes={stats.usedBytes} limitBytes={stats.limitBytes} />

      <p className="text-[11px] text-text-secondary mt-6 tabular-nums">
        <span className="font-medium text-text-primary">{formatBytes(stats.usedBytes) || "0 B"}</span>
        <span className="text-text-tertiary"> de {unlimited ? "Il·limitat" : formatBytes(stats.limitBytes)}</span>
      </p>

      {legend.length > 1 && (
        <ul className="flex flex-wrap gap-x-8 gap-y-2 mt-6" aria-label="Desglossament per categoria">
          {legend.map((s) => (
            <li key={s.id} className="flex items-center gap-4 text-[10px] text-text-tertiary" title={formatBytes(Math.round(s.bytes))}>
              <span className="w-[6px] h-[6px] rounded-full shrink-0" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}

      {level !== "ok" && (
        <p
          role="status"
          className={`flex items-start gap-4 mt-8 text-[10px] leading-snug font-medium ${
            level === "critical" ? "text-red-700" : "text-amber-800"
          }`}
        >
          <AlertTriangle size={11} className="shrink-0 mt-[1px]" />
          {level === "critical" ? "Espai gairebé esgotat. Buida la paperera o elimina fitxers." : "Queda poc espai disponible."}
        </p>
      )}
    </div>
  );
}
