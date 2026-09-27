"use client";

// Diàleg d'estadístiques de descàrrega d'un enllaç públic (taules, sense gràfics).
// API: GET /api/drive/shares/[id]/estadistiques

import { useEffect, useState } from "react";
import { BarChart3, Loader2, X } from "lucide-react";
import type { ShareItem } from "./types";
import { readError } from "./types";

interface Stats {
  total: number;
  visitantsUnics: number;
  perVia: { via: string; count: number }[];
  perFitxer: { nodeId: string | null; nom: string | null; count: number }[];
  perDia: { dia: string; count: number }[];
  perMitja: { mitja: string | null; count: number }[];
}

const VIA_LABEL: Record<string, string> = { DOWNLOAD: "Descàrrega", ZIP: "ZIP", PREVIEW: "Previsualització" };

function Table({ title, head, rows }: { title: string; head: string; rows: [string, number][] }) {
  return (
    <section>
      <h3 className="text-[11px] uppercase tracking-[0.7px] text-text-tertiary mb-6">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-[12px] text-text-tertiary">Sense dades</p>
      ) : (
        <table className="w-full text-left text-[12px]">
          <thead>
            <tr className="border-b border-border text-text-tertiary">
              <th className="py-4 font-medium">{head}</th>
              <th className="py-4 font-medium text-right w-[80px]">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([k, n], i) => (
              <tr key={`${k}-${i}`} className="border-b border-border last:border-b-0">
                <td className="py-4 pr-8 text-text-secondary truncate max-w-[260px]" title={k}>{k}</td>
                <td className="py-4 text-right tabular-nums text-text-primary">{n.toLocaleString("ca")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function ShareStatsDialog({ share, onClose }: { share: ShareItem; onClose: () => void }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/drive/shares/${share.id}/estadistiques`, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(await readError(r, "No s'han pogut carregar les estadístiques"));
        return r.json();
      })
      .then(setStats)
      .catch((e) => { if (e?.name !== "AbortError") setError(e.message); });
    return () => ctrl.abort();
  }, [share.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-16" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Estadístiques"
        className="w-full sm:max-w-[560px] max-h-[90vh] overflow-auto bg-surface rounded-t-card sm:rounded-card shadow-card-md border border-border p-20"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-12 gap-8">
          <h2 className="text-[15px] font-semibold text-text-primary flex items-center gap-6 min-w-0">
            <BarChart3 size={16} className="text-brand shrink-0" />
            <span className="truncate">Estadístiques · {share.node.nom}</span>
          </h2>
          <button type="button" onClick={onClose} aria-label="Tancar" className="p-4 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background">
            <X size={16} />
          </button>
        </div>

        {error ? (
          <p className="text-[13px] text-red-600">{error}</p>
        ) : !stats ? (
          <p className="text-[12px] text-text-tertiary inline-flex items-center gap-6"><Loader2 size={12} className="animate-spin" /> Carregant…</p>
        ) : (
          <div className="space-y-16">
            <div className="grid grid-cols-2 gap-8">
              <div className="p-12 rounded-small border border-border">
                <p className="text-[11px] text-text-tertiary">Accessos</p>
                <p className="text-[20px] font-semibold text-text-primary tabular-nums">{stats.total.toLocaleString("ca")}</p>
              </div>
              <div className="p-12 rounded-small border border-border">
                <p className="text-[11px] text-text-tertiary">Visitants únics</p>
                <p className="text-[20px] font-semibold text-text-primary tabular-nums">{stats.visitantsUnics.toLocaleString("ca")}</p>
              </div>
            </div>
            <Table title="Per tipus" head="Via" rows={stats.perVia.map((r) => [VIA_LABEL[r.via] ?? r.via, r.count])} />
            <Table title="Per fitxer" head="Fitxer" rows={stats.perFitxer.map((r) => [r.nom ?? (r.nodeId ? "(fitxer eliminat)" : "—"), r.count])} />
            <Table title="Per mitjà" head="Mitjà" rows={stats.perMitja.map((r) => [r.mitja ?? "(sense indicar)", r.count])} />
            <Table title="Per dia (últims 90 dies)" head="Dia" rows={stats.perDia.map((r) => [r.dia, r.count])} />
          </div>
        )}
      </div>
    </div>
  );
}
