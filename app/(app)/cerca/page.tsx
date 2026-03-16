"use client";

import { useState, useCallback } from "react";
import { useCerca, useComissions } from "@/lib/hooks";
import type { SearchResult } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";

const tipusOptions = [
  { value: "PREGUNTA_PRESIDENT", label: "Pregunta al President" },
  { value: "PREGUNTA_GOVERN", label: "Pregunta al Govern" },
  { value: "DEFENSA_PROPOSICIO", label: "Defensa de proposició" },
  { value: "DEFENSA_CRITICA", label: "Defensa crítica" },
  { value: "POSICIONAMENT", label: "Posicionament" },
  { value: "COMPAREIXENCA_EXPOSICIO", label: "Compareixença" },
  { value: "DIPUTAT_PREGUNTA", label: "Diputat/da pregunta" },
  { value: "SESSIO_INFORMATIVA", label: "Sessió informativa" },
  { value: "DEBAT_GENERAL", label: "Debat general" },
];

const votacioOptions = [
  { value: "APROVAT", label: "Aprovat" },
  { value: "REBUTJAT", label: "Rebutjat" },
  { value: "ABSTENCIO", label: "Abstenció" },
  { value: "SENSE_VOTACIO", label: "Sense votació" },
];

const tonalidatOptions = [
  { value: "CRITICA", label: "Crítica" },
  { value: "PROPOSITIVA", label: "Propositiva" },
  { value: "INFORMATIVA", label: "Informativa" },
  { value: "NEUTRAL", label: "Neutral" },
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
        <Search size={18} className="absolute left-12 top-1/2 -translate-y-1/2 text-text-tertiary" />
        <input type="text" value={query} onChange={(e) => handleQueryChange(e.target.value)}
          placeholder="Cercar per polític, temes, text..."
          className="w-full pl-40 pr-12 py-12 bg-surface border border-border rounded-card text-[16px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-text-primary transition-colors"
          autoFocus />
        {query && (
          <button onClick={() => { setQuery(""); setDebouncedQuery(""); }}
            className="absolute right-12 top-1/2 -translate-y-1/2 text-text-tertiary hover:text-text-primary">
            <X size={16} />
          </button>
        )}
      </div>

      {/* Filtres toggle */}
      <button onClick={() => setShowFilters(!showFilters)}
        className="flex items-center gap-8 text-[13px] text-text-secondary hover:text-text-primary transition-colors">
        <SlidersHorizontal size={14} />
        Filtres
        {activeFilterCount > 0 && (
          <span className="bg-text-primary text-white text-[10px] font-bold w-[18px] h-[18px] rounded-full flex items-center justify-center">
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

          <div>
            <label className="text-section-label uppercase text-text-tertiary block mb-4">Tonalitat</label>
            <select value={filters.tonalitat || ""} onChange={(e) => updateFilter("tonalitat", e.target.value)}
              className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none">
              <option value="">Totes</option>
              {tonalidatOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          <div>
            <label className="text-section-label uppercase text-text-tertiary block mb-4">Votació</label>
            <select value={filters.votacio || ""} onChange={(e) => updateFilter("votacio", e.target.value)}
              className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none">
              <option value="">Totes</option>
              {votacioOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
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
            <Link key={hit.id} href={`/intervencio/${hit.id}`}>
              <Card hover className="mb-8">
                <div className="flex items-center gap-8 mb-4">
                  <Badge label={hit.comissio} color={comissions?.find((c) => c.nom === hit.comissio)?.color} size="sm" />
                  <span className="text-[12px] text-text-tertiary">{formatShortDate(hit.data)}</span>
                </div>
                <p className="text-[14px] font-medium leading-snug">
                  {hit._formatted?.politic || hit.politic}
                </p>
                {hit.grup && <p className="text-[12px] text-text-tertiary mt-1">{hit.grup}</p>}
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
            </Link>
          ))
        ) : debouncedQuery && !isLoading ? (
          <p className="text-center text-text-tertiary text-[14px] py-32">
            Cap resultat per a &quot;{debouncedQuery}&quot;
          </p>
        ) : !debouncedQuery ? (
          <p className="text-center text-text-tertiary text-[14px] py-32">Escriu per cercar</p>
        ) : null}
      </div>
    </div>
  );
}
