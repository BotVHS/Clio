"use client";

import { useEffect, useState } from "react";

interface QuotaStats {
  usedGB: number;
  limitGB: number;
  percentUsed: number;
}

export function DriveQuotaBar({ userId }: { userId?: string }) {
  const [stats, setStats] = useState<QuotaStats | null>(null);

  useEffect(() => {
    fetch("/api/drive/quota")
      .then((r) => r.json())
      .then(setStats)
      .catch(() => null);
  }, []);

  if (!stats) return null;

  const pct = stats.percentUsed;
  const color = pct > 90 ? "bg-red-500" : pct > 70 ? "bg-yellow-500" : "bg-brand";

  return (
    <div className="px-12 pb-16">
      <div className="flex items-center justify-between mb-4">
        <span className="text-[10px] text-white/40 uppercase tracking-[1px]">Emmagatzematge</span>
        <span className="text-[10px] text-white/50">{pct}%</span>
      </div>
      <div className="w-full h-[4px] bg-white/10 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${color}`}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
      <p className="text-[10px] text-white/35 mt-4">
        {stats.usedGB.toFixed(2)} GB / {stats.limitGB} GB
      </p>
    </div>
  );
}
