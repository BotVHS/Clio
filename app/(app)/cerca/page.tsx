"use client";

import { useState, useCallback } from "react";
import { useCerca, useComissions } from "@/lib/hooks";
import type { SearchResult } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { PreviewableLink } from "@/components/ui/PreviewableLink";

const tipusOptions = [
  { value: "PREGUNTA_GOVERN", label: "Pregunta al Govern" },
  { value: "RESPOSTA_GOVERN", label: "Resposta del Govern" },
  { value: "DEFENSA_PROPOSICIO", label: "Defensa de proposició" },
  { value: "POSICIONAMENT", label: "Posicionament" },
  { value: "COMPAREIXENCA_EXPOSICIO", label: "Compareixença" },
  { value: "SESSIO_INFORMATIVA", label: "Sessió informativa" },
  { value: "PROPOSTA_RESOLUCIO", label: "Proposta de resolució" },
  { value: "DEBAT_GENERAL", label: "Debat general" },
];

function formatShortDate(timestamp: number) {
  return new Date(timestamp * 1000).toLocaleDateString("ca-ES", {
    day: "numeric", month: "short", year: "numeric",
  });
}

export default function CercaPage() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const { data: comissions } = useComissions();

  const debounceRef = useState<ReturnType<typeof setTimeout> | null>(null);
  const handleQueryChange = useCallback(
    (value: string) => {
      setQuery(value);
      if (debounceRef[0]) clearTimeout(debounceRef[0]);
      debounceRef[0] = setTimeout(() => setDebouncedQuery(value), 200);
    },
    [debounceRef]
  );

  const { data, isLoading, isFetching } = useCerca(debouncedQuery, filters);
  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const updateFilter = (key: string, value: string) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  };

  return (
    <div className="space-y-20">
      {/* Barra de cerca */}
      <div className="relative">
        <Search size={17} className="absolute left-16 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
        <input type="text" value={query} onChange={(e) => handleQueryChange(e.target.value)}
          placeholder="Cercar per polític, temes, text..."
          className="w-full pl-44 pr-40 py-10 bg-surface border border-border rounded-card text-[14px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-brand shadow-card focus:shadow-card-hover transition-all"
          autoFocus />
        {query && (
          <button onClick={() => { setQuery(""); setDebouncedQuery(""); }}
            className="absolute right-14 top-1/2 -translate-y-1/2 w-[24px] h-[24px] flex items-center justify-center rounded-full bg-background text-text-tertiary hover:text-text-primary hover:bg-border transition-colors">
            <X size={13} />
          </button>
        )}
      </div>

      {/* Filtres toggle */}
      <button onClick={() => setShowFilters(!showFilters)}
        className={`flex items-center gap-8 text-[13px] px-12 py-6 rounded-pill border shadow-card transition-all ${
          showFilters || activeFilterCount > 0
            ? "border-brand text-brand bg-brand-light"
            : "border-border bg-surface text-text-secondary hover:border-text-tertiary hover:text-text-primary"
        }`}>
        <SlidersHorizontal size={13} />
        Filtres
        {activeFilterCount > 0 && (
          <span className="bg-brand text-white text-[10px] font-bold w-[17px] h-[17px] rounded-full flex items-center justify-center ml-2">
            {activeFilterCount}
          </span>
        )}
      </button>

      {/* Panell de filtres */}
      {showFilters && (
        <div className="space-y-12 p-16 bg-surface border border-border rounded-card">
          <div>
            <label className="text-section-label uppercase text-text-tertiary block mb-4">Comissió</label>
            <select value={filters.comissio || ""} onChange={(e) => updateFilter("comissio", e.target.value)}
              className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none">
              <option value="">Totes</option>
              {comissions?.map((c) => <option key={c.id} value={c.nom}>{c.nom}</option>)}
            </select>
          </div>

          <div>
            <label className="text-section-label uppercase text-text-tertiary block mb-4">Tipus</label>
            <select value={filters.tipusIntervencio || ""} onChange={(e) => updateFilter("tipusIntervencio", e.target.value)}
              className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none">
              <option value="">Tots</option>
              {tipusOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          {activeFilterCount > 0 && (
            <button onClick={() => setFilters({})} className="text-[12px] text-text-secondary underline">
              Esborrar filtres
            </button>
          )}
        </div>
      )}

      {/* Estat resultats */}
      {debouncedQuery && (
        <p className="text-[13px] text-text-secondary">
          {isLoading || isFetching
            ? "Cercant..."
            : data ? `${data.total} resultat${data.total !== 1 ? "s" : ""} per a "${debouncedQuery}"` : ""}
        </p>
      )}

      {/* Resultats */}
      <div className="space-y-8">
        {isLoading ? (
          <><CardSkeleton /><CardSkeleton /><CardSkeleton /></>
        ) : data?.hits?.length ? (
          data.hits.map((hit: SearchResult) => (
            <PreviewableLink key={hit.id} id={hit.id} href={`/intervencio/${hit.id}`}>
              <Card hover className="mb-8">
                <div className="flex items-center gap-8 mb-4">
                  <Badge label={hit.comissio} color={comissions?.find((c) => c.nom === hit.comissio)?.color} size="sm" />
                  <span className="text-[12px] text-text-tertiary">{formatShortDate(hit.data)}</span>
                </div>
                <p className="text-[14px] font-medium leading-snug">
                  {hit._formatted?.politic || hit.politic}
                </p>
                {hit.resum && (
                  <p className="text-[13px] text-text-secondary mt-4 line-clamp-2">{hit.resum}</p>
                )}
                {hit.temesPrincipals?.length > 0 && (
                  <div className="flex gap-4 mt-8 flex-wrap">
                    {hit.temesPrincipals.slice(0, 3).map((t: string) => (
                      <Badge key={t} label={t} size="sm" />
                    ))}
                  </div>
                )}
              </Card>
            </PreviewableLink>
          ))
        ) : debouncedQuery && !isLoading ? (
          <div className="text-center py-40 space-y-10">
            <Search size={32} className="mx-auto text-text-tertiary opacity-30" />
            <p className="text-text-tertiary text-[14px]">Cap resultat per a <span className="font-medium text-text-secondary">&quot;{debouncedQuery}&quot;</span></p>
          </div>
        ) : !debouncedQuery ? (
          <div className="text-center py-40 space-y-10">
            <Search size={32} className="mx-auto text-text-tertiary opacity-30" />
            <p className="text-text-tertiary text-[14px]">Escriu per cercar intervencions</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
