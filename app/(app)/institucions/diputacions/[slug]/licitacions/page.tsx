"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { Gavel, Search, ChevronDown, Loader2, ExternalLink } from "lucide-react";
import { useDiputacioLicitacions } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import type { DiputacioLicitacioItem } from "@/lib/types";

function formatEuro(v: string | null): string {
  if (v === null) return "—";
  return Number(v).toLocaleString("ca-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
}

function formatDate(v: string | null): string {
  if (!v) return "—";
  return new Date(v).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

export default function DiputacioLicitacionsPage() {
  const { slug } = useParams<{ slug: string }>();
  const [q, setQ] = useState("");
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useDiputacioLicitacions(slug, q || undefined);
  const items = data?.pages?.flatMap((p) => p.items) ?? [];

  return (
    <div className="max-w-3xl space-y-16">
      <div>
        <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8">
          <Gavel size={18} /> Licitacions
        </h1>
        <p className="text-[12px] text-text-tertiary mt-3">
          Contractes adjudicats — font: Plataforma de Serveis de Contractació Pública (PSCP), sincronitzat automàticament.
        </p>
      </div>

      <Input
        placeholder="Cerca per objecte, empresa o expedient…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {isLoading ? (
        <Card>Carregant…</Card>
      ) : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
          <Search size={20} className="mx-auto mb-8 text-text-tertiary" />
          Cap licitació trobada.
        </div>
      ) : (
        <>
          <div className="space-y-6">
            {items.map((l: DiputacioLicitacioItem) => (
              <Card key={l.id}>
                <div className="flex items-start justify-between gap-10">
                  <p className="text-[13px] font-medium text-text-primary leading-snug flex-1">{l.objecte}</p>
                  <p className="text-[14px] font-semibold text-text-primary tabular-nums flex-shrink-0">
                    {formatEuro(l.importAdjudicacio)}
                  </p>
                </div>
                <div className="flex items-center gap-6 mt-8 flex-wrap">
                  {l.adjudicatari && <Badge label={l.adjudicatari} size="sm" />}
                  {l.estat && <Badge label={l.estat} size="sm" color="#0F4C81" />}
                  {l.expedient && <span className="text-[11px] text-text-tertiary font-mono">{l.expedient}</span>}
                  <span className="text-[11px] text-text-tertiary ml-auto">{formatDate(l.dataAdjudicacio)}</span>
                  {l.url && (
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-text-tertiary hover:text-text-primary">
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </Card>
            ))}
          </div>
          {hasNextPage && (
            <button
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="w-full py-12 text-[13px] font-medium text-text-secondary hover:text-slate-700 border border-border hover:border-slate-300 rounded-card bg-surface hover:bg-slate-50 transition-all disabled:opacity-50 flex items-center justify-center gap-6"
            >
              {isFetchingNextPage ? <><Loader2 size={12} className="animate-spin" />Carregant...</> : <>Carregar més <ChevronDown size={12} /></>}
            </button>
          )}
        </>
      )}
    </div>
  );
}
