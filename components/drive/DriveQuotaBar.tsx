"use client";

import { useCallback, useEffect, useState } from "react";

interface QuotaStats {
  usedBytes?: string;
  limitBytes?: string;
  usedGB: number;
  limitGB: number;
  percentUsed: number;
}

/** Esdeveniment global que la pàgina d'arxius dispara després de pujar/eliminar/restaurar */
export const DRIVE_QUOTA_CHANGED_EVENT = "drive:quota-changed";

function formatGB(gb: number): string {
  if (!isFinite(gb) || gb <= 0) return "0 GB";
  if (gb < 1) return `${(gb * 1024).toFixed(0)} MB`;
  return `${gb.toFixed(gb >= 100 ? 0 : 2)} GB`;
}

function isQuotaStats(d: unknown): d is QuotaStats {
  if (!d || typeof d !== "object") return false;
  const q = d as Record<string, unknown>;
  return typeof q.usedGB === "number" && typeof q.limitGB === "number";
}

export function DriveQuotaBar() {
  const [stats, setStats] = useState<QuotaStats | null>(null);

  const load = useCallback((signal?: AbortSignal) => {
    fetch("/api/drive/quota", { signal })
      .then((r) => (r.ok ? r.json() : null))
      // Una resposta d'error ({ error }) no ha de trencar el render (usedGB undefined)
      .then((d) => { if (isQuotaStats(d)) setStats(d); })
      .catch(() => null);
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

  if (!stats) return null;

  // Quota 0 / sense límit → sense barra (evita divisió per zero / NaN)
  const unlimited = !(stats.limitGB > 0);
  const rawPct = unlimited ? 0 : (stats.usedGB / stats.limitGB) * 100;
  const pct = isFinite(rawPct) ? Math.max(0, rawPct) : 0;
  const pctLabel = pct > 0 && pct < 1 ? "<1" : String(Math.round(pct));
  const color = pct > 90 ? "bg-red-500" : pct > 70 ? "bg-yellow-500" : "bg-brand";

  return (
    <div className="px-12 pt-10 pb-16">
      <div className="flex items-center justify-between mb-4">
        <span className="text-[10px] text-text-tertiary uppercase tracking-[1px]">Emmagatzematge</span>
        {!unlimited && <span className="text-[10px] text-text-tertiary">{pctLabel}%</span>}
      </div>
      {!unlimited && (
        <div
          className="w-full h-[4px] bg-border rounded-full overflow-hidden"
          role="progressbar"
          aria-label="Espai utilitzat"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(Math.min(pct, 100))}
        >
          <div
            className={`h-full rounded-full transition-all ${color}`}
            style={{ width: `${Math.min(pct, 100)}%` }}
          />
        </div>
      )}
      <p className="text-[10px] text-text-tertiary mt-4">
        {formatGB(stats.usedGB)} / {unlimited ? "Il·limitat" : formatGB(stats.limitGB)}
      </p>
    </div>
  );
}
