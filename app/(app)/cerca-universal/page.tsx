"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Search, Mic, FileText, Landmark, BookOpen, FolderOpen, Sparkles, Share2, Flag } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import type { UniversalHit, UniversalHitType } from "@/lib/cerca-universal";
import { CercaUniversalIA } from "@/components/cerca-universal/CercaUniversalIA";

const TYPE_META: Record<UniversalHitType, { label: string; icon: typeof Search }> = {
  intervencio: { label: "Intervencions", icon: Mic },
  proposta_resolucio: { label: "Propostes de Resolució", icon: FileText },
  municipi_decret: { label: "Municipi", icon: Landmark },
  programa_punt: { label: "Programa", icon: Flag },
  coneixement: { label: "Base de Coneixement", icon: BookOpen },
  drive: { label: "Arxius", icon: FolderOpen },
  post_social: { label: "Xarxes Socials", icon: Share2 },
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

type SearchMode = "rapida" | "ia";

export default function CercaUniversalPage() {
  const [searchMode, setSearchMode] = useState<SearchMode>("rapida");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<UniversalHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [tookMs, setTookMs] = useState<number | null>(null);
  const [activeTypes, setActiveTypes] = useState<Set<UniversalHitType>>(new Set());

  const search = useCallback(async (q: string) => {
    if (!q.trim()) { setHits([]); setTookMs(null); return; }
    setLoading(true);
    try {
      const res = await fetch(`/api/cerca-universal?q=${encodeURIComponent(q)}`);
      if (!res.ok) return;
      const data = await res.json();
      setHits(data.hits ?? []);
      setTookMs(data.tookMs ?? null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => search(query), 300);
    return () => clearTimeout(t);
  }, [query, search]);

  function toggleType(type: UniversalHitType) {
    setActiveTypes((prev) => {
      const next = new Set(Array.from(prev));
      if (next.has(type)) next.delete(type); else next.add(type);
      return next;
    });
  }

  const typesPresent = Array.from(new Set(hits.map((h) => h.type))) as UniversalHitType[];
  const visibleHits = activeTypes.size === 0 ? hits : hits.filter((h) => activeTypes.has(h.type));

  return (
    <div className="max-w-3xl space-y-20">
      <div>
        <h1 className="text-page-title flex items-center gap-10">
          <Search size={20} className="text-brand" />
          Cerca universal
        </h1>
        <p className="text-[13px] text-text-secondary mt-6">
          Cerca semàntica sobre intervencions, propostes, municipi, la base de coneixement i arxius alhora.
        </p>
      </div>

      <div className="flex items-center border border-border rounded-card overflow-hidden bg-surface shadow-card w-fit">
        <button
          type="button"
          onClick={() => setSearchMode("rapida")}
          className={`flex items-center gap-6 px-14 py-7 text-[12px] font-medium transition-all ${
            searchMode === "rapida" ? "bg-brand text-white" : "text-text-secondary hover:text-text-primary hover:bg-background"
          }`}
        >
          <Search size={12} />Cerca ràpida
        </button>
        <button
          type="button"
          onClick={() => setSearchMode("ia")}
          className={`flex items-center gap-6 px-14 py-7 text-[12px] font-medium border-l border-border transition-all ${
            searchMode === "ia" ? "bg-brand text-white" : "text-text-secondary hover:text-text-primary hover:bg-background"
          }`}
        >
          <Sparkles size={12} />Cerca IA
        </button>
      </div>

      {searchMode === "ia" ? (
        <CercaUniversalIA />
      ) : (
        <>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Escriu per cercar…"
        autoFocus
      />

      {typesPresent.length > 1 && (
        <div className="flex flex-wrap gap-6">
          {typesPresent.map((type) => {
            const meta = TYPE_META[type];
            const active = activeTypes.has(type);
            return (
              <button
                key={type}
                type="button"
                onClick={() => toggleType(type)}
                className={`text-[11px] font-medium px-10 py-5 rounded-pill border transition-colors ${
                  active ? "bg-brand text-white border-brand" : "border-border text-text-secondary hover:border-text-tertiary"
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
      )}

      {tookMs !== null && !loading && (
        <p className="text-[11px] text-text-tertiary">{visibleHits.length} resultats · {tookMs} ms</p>
      )}

      {loading && (
        <div className="space-y-8">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-[64px] rounded-card" />)}
        </div>
      )}

      {!loading && query.trim() && visibleHits.length === 0 && (
        <p className="text-[13px] text-text-tertiary py-24 text-center">Cap resultat per &quot;{query}&quot;</p>
      )}

      <div className="space-y-8">
        {!loading && visibleHits.map((hit) => {
          const meta = TYPE_META[hit.type];
          const Icon = meta.icon;
          return (
            <Link key={`${hit.type}-${hit.id}`} href={hit.url}>
              <Card hover className="flex items-start gap-12">
                <Icon size={16} className="text-text-tertiary mt-2 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium text-text-primary truncate">{hit.title}</p>
                  {hit.snippet && <p className="text-[12px] text-text-secondary mt-2 line-clamp-2">{hit.snippet}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[10px] uppercase tracking-wide text-text-tertiary">{meta.label}</p>
                  <p className="text-[11px] text-text-tertiary mt-2">{formatDate(hit.date)}</p>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
}
