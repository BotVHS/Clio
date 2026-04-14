"use client";

import { useState, useCallback, useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import {
  Search, SlidersHorizontal, Sparkles, X, ChevronLeft, ChevronRight,
  Brain, Zap, FileText, Loader2, History, Trash2, ChevronDown, ChevronUp,
  Info, Menu,
} from "lucide-react";
import { IntervencionsSidebar, type IntervencionView } from "@/components/intervencions/IntervencionsSidebar";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { PreviewableLink } from "@/components/ui/PreviewableLink";
import { useCerca, useComissions, useIntervencions, useIntervencionsByMonth } from "@/lib/hooks";
import type { SearchResult, IntervencioWithRelations } from "@/lib/types";
import Link from "next/link";

// ─── Constants ──────────────────────────────────────────────────────────────

const TIPUS_LABELS: Record<string, string> = {
  PREGUNTA_GOVERN:       "Pregunta al Govern",
  RESPOSTA_GOVERN:       "Resposta del Govern",
  DEFENSA_PROPOSICIO:    "Defensa de proposició",
  POSICIONAMENT:         "Posicionament",
  COMPAREIXENCA_EXPOSICIO: "Compareixença",
  SESSIO_INFORMATIVA:    "Sessió informativa",
  PROPOSTA_RESOLUCIO:    "Proposta de resolució",
  DEBAT_GENERAL:         "Debat general",
};

const TIPUS_OPTIONS = Object.entries(TIPUS_LABELS).map(([value, label]) => ({ value, label }));

const DAYS_CA   = ["Dl", "Dt", "Dc", "Dj", "Dv", "Ds", "Dg"];
const MONTHS_CA = ["Gener", "Febrer", "Març", "Abril", "Maig", "Juny", "Juliol", "Agost", "Setembre", "Octubre", "Novembre", "Desembre"];

function formatShortDate(ts: number) {
  return new Date(ts * 1000).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}
function formatShortDateStr(d: string) {
  return new Date(d).toLocaleDateString("ca-ES", { day: "numeric", month: "short" });
}

// ─── Vista TOTES ──────────────────────────────────────────────────────────────

function ViewTotes({ onSwitchToIA }: { onSwitchToIA: () => void }) {
  const [query, setQuery]               = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [showFilters, setShowFilters]   = useState(false);
  const [filters, setFilters]           = useState<Record<string, string>>({});
  const { data: comissions }            = useComissions();
  const debounceRef                     = useState<ReturnType<typeof setTimeout> | null>(null);

  const handleQueryChange = useCallback(
    (value: string) => {
      setQuery(value);
      if (debounceRef[0]) clearTimeout(debounceRef[0]);
      debounceRef[0] = setTimeout(() => setDebouncedQuery(value), 250);
    },
    [debounceRef]
  );

  const { data: searchData, isLoading: searchLoading, isFetching: searchFetching } = useCerca(debouncedQuery, filters);
  const { data: listData, isLoading: listLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useIntervencions();
  const allIntervencions = listData?.pages?.flatMap((p) => p.items) || [];

  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const updateFilter = (key: string, value: string) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  };

  const isSearchMode = debouncedQuery.length > 0 || activeFilterCount > 0;

  return (
    <div className="space-y-16 max-w-2xl">
      {/* Barra de cerca principal */}
      <div className="space-y-8">
        <div className="flex gap-8 items-stretch">
          {/* Input */}
          <div className="relative flex-1">
            <Search size={16} className="absolute left-14 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Cerca intervencions per polític, tema, text..."
              className="w-full pl-40 pr-36 py-11 bg-surface border border-border rounded-card text-[14px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-brand shadow-card focus:shadow-card-hover transition-all"
            />
            {query && (
              <button
                onClick={() => { setQuery(""); setDebouncedQuery(""); }}
                className="absolute right-12 top-1/2 -translate-y-1/2 w-[22px] h-[22px] flex items-center justify-center rounded-full bg-background text-text-tertiary hover:text-text-primary hover:bg-border transition-colors"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* Filtres */}
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-6 px-12 py-8 rounded-card border text-[13px] font-medium shadow-card transition-all ${
              showFilters || activeFilterCount > 0
                ? "border-brand text-brand bg-brand-light"
                : "border-border bg-surface text-text-secondary hover:border-text-tertiary hover:text-text-primary"
            }`}
          >
            <SlidersHorizontal size={13} />
            <span className="hidden sm:inline">Filtres</span>
            {activeFilterCount > 0 && (
              <span className="bg-brand text-white text-[10px] font-bold w-[16px] h-[16px] rounded-full flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* IA button */}
          <button
            onClick={onSwitchToIA}
            className="flex items-center gap-6 px-12 py-8 rounded-card border border-brand/30 bg-brand-light text-brand text-[13px] font-medium shadow-card hover:bg-brand hover:text-white transition-all"
          >
            <Sparkles size={13} />
            <span className="hidden sm:inline">Cerca IA</span>
          </button>
        </div>

        {/* Panell de filtres */}
        {showFilters && (
          <div className="p-14 bg-surface border border-border rounded-card space-y-12 shadow-card">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Comissió</label>
                <select
                  value={filters.comissio || ""}
                  onChange={(e) => updateFilter("comissio", e.target.value)}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-brand"
                >
                  <option value="">Totes</option>
                  {comissions?.map((c) => <option key={c.id} value={c.nom}>{c.nom}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Tipus</label>
                <select
                  value={filters.tipusIntervencio || ""}
                  onChange={(e) => updateFilter("tipusIntervencio", e.target.value)}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-brand"
                >
                  <option value="">Tots</option>
                  {TIPUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </div>
            {activeFilterCount > 0 && (
              <button onClick={() => setFilters({})} className="text-[12px] text-text-secondary underline">
                Esborrar filtres
              </button>
            )}
          </div>
        )}
      </div>

      {/* Resultats de cerca */}
      {isSearchMode ? (
        <div className="space-y-8">
          {debouncedQuery && (
            <p className="text-[13px] text-text-secondary">
              {searchLoading || searchFetching
                ? "Cercant..."
                : searchData ? `${searchData.total} resultat${searchData.total !== 1 ? "s" : ""} per a "${debouncedQuery}"` : ""}
            </p>
          )}
          {searchLoading ? (
            <><CardSkeleton /><CardSkeleton /><CardSkeleton /></>
          ) : searchData?.hits?.length ? (
            searchData.hits.map((hit: SearchResult) => (
              <PreviewableLink key={hit.id} id={hit.id} href={`/intervencio/${hit.id}`}>
                <Card hover className="mb-8">
                  <div className="flex items-center gap-8 mb-4">
                    <Badge label={hit.comissio} color={comissions?.find((c) => c.nom === hit.comissio)?.color} size="sm" />
                    <span className="text-[12px] text-text-tertiary">{formatShortDate(hit.data)}</span>
                  </div>
                  <p className="text-[14px] font-semibold leading-snug text-text-primary">
                    {hit._formatted?.politic || hit.politic}
                  </p>
                  {hit.resum && <p className="text-[13px] text-text-secondary mt-4 line-clamp-2">{hit.resum}</p>}
                  {hit.temesPrincipals?.length > 0 && (
                    <div className="flex gap-4 mt-8 flex-wrap">
                      {hit.temesPrincipals.slice(0, 3).map((t: string) => <Badge key={t} label={t} size="sm" />)}
                    </div>
                  )}
                </Card>
              </PreviewableLink>
            ))
          ) : !searchLoading && debouncedQuery ? (
            <div className="text-center py-40 space-y-8">
              <Search size={28} className="mx-auto text-text-tertiary opacity-30" />
              <p className="text-text-tertiary text-[14px]">Cap resultat per a <span className="font-medium">&ldquo;{debouncedQuery}&rdquo;</span></p>
            </div>
          ) : null}
        </div>
      ) : (
        /* Llista per defecte */
        <div className="space-y-8">
          <div className="flex items-center gap-8">
            <span className="w-[3px] h-[14px] rounded-full bg-brand" />
            <p className="text-[10px] font-bold tracking-[1.5px] uppercase text-text-tertiary">TOTES LES INTERVENCIONS</p>
          </div>
          {listLoading ? (
            <><CardSkeleton /><CardSkeleton /><CardSkeleton /></>
          ) : allIntervencions.length > 0 ? (
            <>
              {allIntervencions.map((item) => (
                <PreviewableLink key={item.id} id={item.id} href={`/intervencio/${item.id}`}>
                  <Card hover className="mb-8">
                    <div className="flex items-center gap-6 mb-6 flex-wrap">
                      {item.comissio && <Badge label={item.comissio.nom} color={item.comissio.color} size="sm" />}
                      {item.tipusIntervencio && (
                        <span className="text-[10px] font-semibold px-8 py-[3px] rounded-pill border border-border text-text-tertiary bg-background">
                          {TIPUS_LABELS[item.tipusIntervencio] || ""}
                        </span>
                      )}
                      <span className="text-[12px] text-text-tertiary ml-auto">{formatShortDateStr(String(item.data))}</span>
                    </div>
                    <p className="text-[14px] font-semibold leading-snug text-text-primary">{item.politic}</p>
                    {item.resum && <p className="text-[13px] text-text-secondary mt-6 leading-relaxed line-clamp-2">{item.resum}</p>}
                    {item.temesPrincipals?.length > 0 && (
                      <div className="flex gap-4 mt-8 flex-wrap">
                        {item.temesPrincipals.slice(0, 3).map((t: string) => <Badge key={t} label={t} size="sm" />)}
                      </div>
                    )}
                  </Card>
                </PreviewableLink>
              ))}
              {hasNextPage && (
                <button
                  onClick={() => fetchNextPage()}
                  disabled={isFetchingNextPage}
                  className="w-full py-10 text-[13px] text-text-secondary hover:text-text-primary border border-border rounded-card bg-surface hover:bg-background transition-colors disabled:opacity-50"
                >
                  {isFetchingNextPage ? "Carregant..." : "Carregar més"}
                </button>
              )}
            </>
          ) : (
            <p className="text-[14px] text-text-tertiary py-16">Cap intervenció encara</p>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Vista CALENDARI ───────────────────────────────────────────────────────────

function getDaysInMonth(year: number, month: number) { return new Date(year, month, 0).getDate(); }
function getFirstDayOfWeek(year: number, month: number) {
  const day = new Date(year, month - 1, 1).getDay();
  return day === 0 ? 6 : day - 1;
}

function ViewCalendari() {
  const now = new Date();
  const [year, setYear]       = useState(now.getFullYear());
  const [month, setMonth]     = useState(now.getMonth() + 1);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const { data: intervencionsData } = useIntervencionsByMonth(year, month);

  const prevMonth = () => { if (month === 1) { setMonth(12); setYear(year - 1); } else setMonth(month - 1); setSelectedDay(null); };
  const nextMonth = () => { if (month === 12) { setMonth(1); setYear(year + 1); } else setMonth(month + 1); setSelectedDay(null); };

  const intervenciosByDay = useMemo(() => {
    const map = new Map<number, IntervencioWithRelations[]>();
    intervencionsData?.items?.forEach((iv) => {
      const d = new Date(iv.data).getUTCDate();
      map.set(d, [...(map.get(d) || []), iv]);
    });
    return map;
  }, [intervencionsData]);

  const daysInMonth = getDaysInMonth(year, month);
  const firstDay    = getFirstDayOfWeek(year, month);
  const isToday     = (day: number) => day === now.getDate() && month === now.getMonth() + 1 && year === now.getFullYear();
  const selectedIntervencions: IntervencioWithRelations[] = selectedDay ? intervenciosByDay.get(selectedDay) || [] : [];

  return (
    <div className="space-y-20 max-w-xl">
      {/* Month nav */}
      <div className="flex items-center justify-between">
        <button onClick={prevMonth} className="w-[36px] h-[36px] flex items-center justify-center rounded-card border border-border bg-surface shadow-card text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-all">
          <ChevronLeft size={16} />
        </button>
        <h2 className="text-[16px] font-bold text-text-primary tracking-tight">{MONTHS_CA[month - 1]} {year}</h2>
        <button onClick={nextMonth} className="w-[36px] h-[36px] flex items-center justify-center rounded-card border border-border bg-surface shadow-card text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-all">
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Grid */}
      <div className="bg-surface border border-border rounded-card p-16 shadow-card">
        <div className="grid grid-cols-7 mb-12">
          {DAYS_CA.map((d) => <div key={d} className="text-center text-[11px] font-bold text-text-tertiary tracking-widest uppercase">{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-y-2">
          {Array.from({ length: firstDay }).map((_, i) => <div key={`e-${i}`} />)}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const dayIvs = intervenciosByDay.get(day) || [];
            const selected = selectedDay === day;
            const today = isToday(day);
            const colors = Array.from(new Set(dayIvs.map((iv) => iv.comissio?.color ?? "#0f4c81"))).slice(0, 3);
            return (
              <button key={day} onClick={() => setSelectedDay(selected ? null : day)}
                className={`relative flex flex-col items-center py-6 rounded-card transition-all ${
                  selected ? "bg-brand text-white shadow-card" : today ? "bg-brand-light text-brand font-bold" : "hover:bg-background text-text-primary"
                }`}>
                <span className="text-[13px] leading-none">{day}</span>
                {dayIvs.length > 0 && (
                  <div className="flex gap-[3px] mt-[4px]">
                    {colors.map((color, idx) => (
                      <div key={idx} className="w-[5px] h-[5px] rounded-full" style={{ backgroundColor: selected ? "rgba(255,255,255,0.7)" : today ? "#0f4c81" : color }} />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected day */}
      {selectedDay !== null && (
        <div className="space-y-12">
          <p className="text-[10px] font-bold uppercase tracking-widest text-text-tertiary">{selectedDay} {MONTHS_CA[month - 1]}</p>
          {selectedIntervencions.length > 0 ? (
            <div className="space-y-8">
              {selectedIntervencions.map((iv) => (
                <Link key={iv.id} href={`/intervencio/${iv.id}`}>
                  <Card hover className="mb-8">
                    <div className="flex items-center gap-8 mb-4">
                      {iv.comissio && <Badge label={iv.comissio.nom} color={iv.comissio.color} size="sm" />}
                      <span className="text-[11px] text-text-tertiary uppercase tracking-wide">{TIPUS_LABELS[iv.tipusIntervencio] || iv.tipusIntervencio}</span>
                    </div>
                    <p className="text-[14px] font-medium">{iv.politic}</p>
                    {iv.resum && <p className="text-[13px] text-text-secondary mt-6 leading-relaxed line-clamp-3">{iv.resum}</p>}
                  </Card>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-text-tertiary">Cap intervenció aquest dia</p>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Vista CERCA ───────────────────────────────────────────────────────────────

function ViewCerca() {
  const [query, setQuery]               = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [showFilters, setShowFilters]   = useState(false);
  const [filters, setFilters]           = useState<Record<string, string>>({});
  const { data: comissions }            = useComissions();
  const debounceRef                     = useState<ReturnType<typeof setTimeout> | null>(null);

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
    setFilters((prev) => { const next = { ...prev }; if (value) next[key] = value; else delete next[key]; return next; });
  };

  return (
    <div className="space-y-16 max-w-2xl">
      <div className="relative">
        <Search size={16} className="absolute left-14 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
        <input type="text" value={query} onChange={(e) => handleQueryChange(e.target.value)}
          placeholder="Cercar per polític, temes, text..."
          className="w-full pl-40 pr-40 py-10 bg-surface border border-border rounded-card text-[14px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-brand shadow-card focus:shadow-card-hover transition-all"
          autoFocus />
        {query && (
          <button onClick={() => { setQuery(""); setDebouncedQuery(""); }}
            className="absolute right-12 top-1/2 -translate-y-1/2 w-[22px] h-[22px] flex items-center justify-center rounded-full bg-background text-text-tertiary hover:text-text-primary transition-colors">
            <X size={12} />
          </button>
        )}
      </div>

      <button onClick={() => setShowFilters(!showFilters)}
        className={`flex items-center gap-8 text-[13px] px-12 py-6 rounded-pill border shadow-card transition-all ${
          showFilters || activeFilterCount > 0 ? "border-brand text-brand bg-brand-light" : "border-border bg-surface text-text-secondary hover:border-text-tertiary"
        }`}>
        <SlidersHorizontal size={13} />
        Filtres
        {activeFilterCount > 0 && <span className="bg-brand text-white text-[10px] font-bold w-[16px] h-[16px] rounded-full flex items-center justify-center ml-1">{activeFilterCount}</span>}
      </button>

      {showFilters && (
        <div className="space-y-12 p-14 bg-surface border border-border rounded-card">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Comissió</label>
            <select value={filters.comissio || ""} onChange={(e) => updateFilter("comissio", e.target.value)} className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none">
              <option value="">Totes</option>
              {comissions?.map((c) => <option key={c.id} value={c.nom}>{c.nom}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Tipus</label>
            <select value={filters.tipusIntervencio || ""} onChange={(e) => updateFilter("tipusIntervencio", e.target.value)} className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none">
              <option value="">Tots</option>
              {TIPUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          {activeFilterCount > 0 && <button onClick={() => setFilters({})} className="text-[12px] text-text-secondary underline">Esborrar filtres</button>}
        </div>
      )}

      {debouncedQuery && (
        <p className="text-[13px] text-text-secondary">
          {isLoading || isFetching ? "Cercant..." : data ? `${data.total} resultats per a "${debouncedQuery}"` : ""}
        </p>
      )}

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
                <p className="text-[14px] font-semibold leading-snug text-text-primary">{hit._formatted?.politic || hit.politic}</p>
                {hit.resum && <p className="text-[13px] text-text-secondary mt-4 line-clamp-2">{hit.resum}</p>}
                {hit.temesPrincipals?.length > 0 && (
                  <div className="flex gap-4 mt-8 flex-wrap">
                    {hit.temesPrincipals.slice(0, 3).map((t: string) => <Badge key={t} label={t} size="sm" />)}
                  </div>
                )}
              </Card>
            </PreviewableLink>
          ))
        ) : debouncedQuery && !isLoading ? (
          <div className="text-center py-40 space-y-8">
            <Search size={28} className="mx-auto text-text-tertiary opacity-30" />
            <p className="text-text-tertiary text-[14px]">Cap resultat per a &ldquo;{debouncedQuery}&rdquo;</p>
          </div>
        ) : (
          <div className="text-center py-40 space-y-8">
            <Search size={28} className="mx-auto text-text-tertiary opacity-30" />
            <p className="text-text-tertiary text-[14px]">Escriu per cercar intervencions</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Vista CERCA IA ───────────────────────────────────────────────────────────

interface HitItem { id: string; politic: string; data: number; resum: string | null; tipusIntervencio: string | null; comissio: string | null; score?: number | null; }
interface IASearchResult { hits: HitItem[]; answer: string; mode: "hybrid" | "semantic" | "keyword" | "none"; }
interface HistorialItem { id: string; query: string; answer: string; hits: HitItem[]; createdAt: string; }
type Step = "understanding" | "embedding" | "searching" | "interpreting" | null;
type ForceMode = "auto" | "semantic" | "keyword";

const MODE_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode; desc: string }> = {
  hybrid:  { label: "Híbrida",      color: "border-brand text-brand bg-brand-light",            icon: <Zap size={11} />,    desc: "Semàntica + full-text" },
  semantic:{ label: "Semàntica",    color: "border-purple-300 text-purple-700 bg-purple-50",     icon: <Brain size={11} />,  desc: "Per similitud d'embeddings" },
  keyword: { label: "Full-text",    color: "border-border text-text-secondary bg-background",   icon: <Search size={11} />, desc: "Per paraules clau" },
  none:    { label: "Sense resultats", color: "border-border text-text-tertiary bg-background", icon: <FileText size={11} />, desc: "Cap resultat" },
};

const STEP_LABELS: Record<NonNullable<Step>, string> = {
  understanding: "Entenent la consulta",
  embedding:     "Generant embedding semàntic",
  searching:     "Cercant intervencions",
  interpreting:  "Interpretant resultats",
};

function AnswerText({ text, hits }: { text: string; hits: HitItem[] }) {
  const byId = new Map(hits.map((h) => [h.id, h]));
  return (
    <div className="text-[14px] text-text-primary leading-relaxed">
      {text.split(/(\[REF:[^\]]+\])/g).map((part, i) => {
        const m = part.match(/^\[REF:([^\]]+)\]$/);
        if (m) {
          const hit = byId.get(m[1]);
          return (
            <Link key={i} href={`/intervencio/${m[1]}`}
              className="inline-flex items-center gap-4 px-6 py-1 mx-1 rounded-small bg-brand-light text-brand text-[12px] font-medium hover:bg-brand hover:text-white transition-colors"
              title={hit ? `${hit.politic}${hit.resum ? " — " + hit.resum : ""}` : m[1]}>
              <Sparkles size={10} />
              {hit ? hit.politic.split(" ").slice(-1)[0] : "→"}
            </Link>
          );
        }
        return <span key={i}>{part.split("\n").map((line, j, arr) => <span key={j}>{line}{j < arr.length - 1 && <br />}</span>)}</span>;
      })}
    </div>
  );
}

function IAHitCard({ hit, index }: { hit: HitItem; index: number }) {
  return (
    <PreviewableLink id={hit.id} href={`/intervencio/${hit.id}`}>
      <div className="group flex gap-12 bg-surface border border-border rounded-card p-14 hover:border-brand hover:shadow-card-hover transition-all duration-150">
        <div className="flex-shrink-0 w-[26px] h-[26px] rounded-full bg-background border border-border flex items-center justify-center text-[11px] font-bold text-text-tertiary group-hover:bg-brand group-hover:border-brand group-hover:text-white transition-all mt-[2px]">
          {index + 1}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-6 mb-6 flex-wrap">
            {hit.tipusIntervencio && <span className="px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-brand/30 text-brand bg-brand-light">{TIPUS_LABELS[hit.tipusIntervencio] || hit.tipusIntervencio}</span>}
            {hit.comissio && <span className="px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-border text-text-tertiary bg-background">{hit.comissio}</span>}
            {hit.score != null && hit.score > 0 && <span className="ml-auto flex items-center gap-4 px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-green-200 text-green-700 bg-green-50">{Math.round(hit.score * 100)}%</span>}
          </div>
          <p className="text-[13px] font-semibold text-text-primary group-hover:text-brand transition-colors leading-snug">{hit.politic}</p>
          {hit.resum && <p className="text-[12px] text-text-secondary mt-4 line-clamp-2 leading-relaxed">{hit.resum}</p>}
          {hit.data > 0 && <p className="text-[11px] text-text-tertiary mt-6">{new Date(hit.data * 1000).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" })}</p>}
        </div>
      </div>
    </PreviewableLink>
  );
}

function IAHistorialPanel({ onRestore }: { onRestore: (item: HistorialItem) => void }) {
  const [items, setItems]     = useState<HistorialItem[] | null>(null);
  const [open, setOpen]       = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => { if (open && items === null) fetch("/api/cerca-ia/historial").then((r) => r.ok ? r.json() : []).then(setItems).catch(() => []); }, [open, items]);

  async function handleClear() {
    setClearing(true);
    await fetch("/api/cerca-ia/historial", { method: "DELETE" });
    setItems([]);
    setClearing(false);
  }

  return (
    <div className="border border-border rounded-card overflow-hidden shadow-card">
      <button onClick={() => setOpen((v) => !v)} className="flex items-center justify-between w-full px-14 py-11 bg-surface hover:bg-background transition-colors">
        <span className="flex items-center gap-8 text-[13px] font-medium text-text-secondary"><History size={14} className="text-text-tertiary" />Consultes anteriors</span>
        {open ? <ChevronUp size={13} className="text-text-tertiary" /> : <ChevronDown size={13} className="text-text-tertiary" />}
      </button>
      {open && (
        <div className="border-t border-border">
          {items === null ? <div className="p-16 text-center text-[13px] text-text-tertiary">Carregant...</div>
          : items.length === 0 ? <div className="py-24 flex flex-col items-center gap-8"><History size={22} className="text-text-tertiary/30" /><p className="text-[13px] text-text-tertiary">Cap consulta desada</p></div>
          : (
            <>
              <div className="divide-y divide-border max-h-[240px] overflow-y-auto">
                {items.map((item) => (
                  <button key={item.id} onClick={() => onRestore(item)} className="w-full text-left px-14 py-11 hover:bg-background transition-colors group">
                    <p className="text-[13px] text-text-primary font-medium truncate group-hover:text-brand">{item.query}</p>
                    <p className="text-[11px] text-text-tertiary mt-2">{new Date(item.createdAt).toLocaleDateString("ca-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
                  </button>
                ))}
              </div>
              <div className="border-t border-border px-14 py-9 flex justify-end">
                <button onClick={handleClear} disabled={clearing} className="flex items-center gap-6 text-[12px] text-text-tertiary hover:text-red-500 transition-colors">
                  <Trash2 size={11} />Esborrar historial
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ViewCercaIA() {
  const [query, setQuery]         = useState("");
  const [forceMode, setForceMode] = useState<ForceMode>("auto");
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep]           = useState<Step>(null);
  const [stepMsg, setStepMsg]     = useState("");
  const [result, setResult]       = useState<IASearchResult | null>(null);
  const [error, setError]         = useState<string | null>(null);
  const [showModeInfo, setShowModeInfo] = useState(false);

  function handleRestore(item: HistorialItem) {
    setResult({ hits: item.hits, answer: item.answer, mode: "keyword" });
    setQuery(item.query);
    setError(null);
    setStep(null);
  }

  async function handleSearch(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isLoading) return;
    setIsLoading(true); setResult(null); setError(null);
    setStep("understanding"); setStepMsg("Entenent la consulta...");
    try {
      const res = await fetch("/api/cerca-ia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: trimmed, forceMode }) });
      if (!res.ok || !res.body) { setError((await res.json().catch(() => ({}))).error || `Error ${res.status}`); return; }
      const reader = res.body.getReader(); const decoder = new TextDecoder(); let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === "step") { setStep(msg.step); setStepMsg(msg.msg || msg.step); }
            else if (msg.type === "done") { setResult({ hits: msg.hits, answer: msg.answer, mode: msg.mode || "keyword" }); setStep(null); }
            else if (msg.type === "error") { setError(msg.msg || "Error desconegut"); setStep(null); }
          } catch { /* malformed */ }
        }
      }
    } catch (err) { setError(err instanceof Error ? err.message : "Error de connexió"); setStep(null); }
    finally { setIsLoading(false); }
  }

  const FORCE_MODES: { value: ForceMode; label: string; icon: React.ReactNode }[] = [
    { value: "auto",     label: "Automàtic", icon: <Zap size={12} />    },
    { value: "semantic", label: "Semàntic",  icon: <Brain size={12} />  },
    { value: "keyword",  label: "Full-text", icon: <Search size={12} /> },
  ];
  const modeCfg = result ? (MODE_CONFIG[result.mode] || MODE_CONFIG.keyword) : null;

  return (
    <div className="space-y-16 max-w-2xl">
      {/* Header */}
      <div className="relative overflow-hidden rounded-card bg-brand px-20 py-16 shadow-card-md">
        <div className="absolute -top-10 -right-10 w-[80px] h-[80px] rounded-full bg-white/5 pointer-events-none" />
        <div className="flex items-center gap-12">
          <div className="w-[32px] h-[32px] rounded-card bg-white/15 flex items-center justify-center flex-shrink-0"><Brain size={15} className="text-white" /></div>
          <div>
            <h2 className="text-[15px] font-bold text-white leading-none">Cerca amb Intel·ligència Artificial</h2>
            <p className="text-[11px] text-white/50 mt-2">Cerca per significat · Full-text · Interpretació IA</p>
          </div>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSearch}>
        <div className="rounded-t-card border border-border shadow-card overflow-hidden focus-within:border-brand focus-within:shadow-card-hover transition-all">
          <textarea value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSearch(); }}
            placeholder={`Pregunta en llengua natural: "Quan hem parlat de medi ambient?"`}
            rows={2} disabled={isLoading}
            className="w-full px-14 py-12 bg-surface text-[14px] text-text-primary placeholder:text-text-tertiary outline-none resize-none" />
          <div className="flex items-center justify-between px-12 py-8 bg-background border-t border-border rounded-b-card">
            <p className="text-[11px] text-text-tertiary hidden sm:block">⌘ + Enter per cercar</p>
            <button type="submit" disabled={isLoading || !query.trim()}
              className="flex items-center gap-6 px-14 py-6 bg-brand text-white text-[13px] font-semibold rounded-small hover:bg-brand-hover disabled:opacity-40 disabled:pointer-events-none ml-auto shadow-sm transition-all">
              {isLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              {isLoading ? "Processant..." : "Cercar"}
            </button>
          </div>
        </div>
        <div className="flex items-center gap-8 mt-8">
          <div className="flex items-center border border-border rounded-card overflow-hidden bg-surface shadow-card">
            {FORCE_MODES.map((opt, i) => (
              <button key={opt.value} type="button" onClick={() => setForceMode(opt.value)}
                className={`flex items-center gap-6 px-12 py-6 text-[12px] font-medium transition-all ${i > 0 ? "border-l border-border" : ""} ${forceMode === opt.value ? "bg-brand text-white" : "text-text-secondary hover:text-text-primary hover:bg-background"}`}>
                {opt.icon}<span className="hidden sm:inline">{opt.label}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setShowModeInfo((v) => !v)}
            className="w-[28px] h-[28px] rounded-full border border-border bg-surface flex items-center justify-center text-text-tertiary hover:text-brand hover:border-brand transition-colors shadow-card flex-shrink-0">
            <Info size={12} />
          </button>
        </div>
        {showModeInfo && (
          <div className="mt-8 p-12 bg-surface border border-border rounded-card shadow-card text-[12px] text-text-secondary space-y-6">
            <p><span className="font-semibold text-text-primary">Automàtic: </span>Usa embeddings semàntics si estan disponibles, combinat amb cerca full-text.</p>
            <p><span className="font-semibold text-text-primary">Semàntic: </span>Cerca per similitud de concepte. Requereix embeddings generats.</p>
            <p><span className="font-semibold text-text-primary">Full-text: </span>Cerca ràpida per paraules clau.</p>
          </div>
        )}
      </form>

      {!isLoading && <IAHistorialPanel onRestore={handleRestore} />}

      {isLoading && step && (
        <div className="bg-surface border border-border rounded-card overflow-hidden shadow-card">
          <div className="px-16 py-10 bg-brand-light border-b border-brand/15 flex items-center gap-10">
            <Loader2 size={14} className="text-brand animate-spin" />
            <p className="text-[13px] font-semibold text-brand">{stepMsg}</p>
          </div>
          <div className="px-16 py-10 flex items-center gap-0 flex-wrap">
            {(["understanding", "embedding", "searching", "interpreting"] as NonNullable<Step>[]).map((s, i, arr) => {
              const idx = arr.indexOf(step!);
              const done = i < idx; const active = i === idx;
              return (
                <div key={s} className="flex items-center">
                  <span className={`flex items-center gap-4 px-8 py-4 rounded-pill text-[11px] font-semibold border transition-all ${done ? "border-green-300 text-green-600 bg-green-50" : active ? "border-brand text-brand bg-brand-light" : "border-border text-text-tertiary bg-background"}`}>
                    {done ? <svg width="10" height="8" viewBox="0 0 10 8" fill="none"><path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    : active ? <Loader2 size={10} className="animate-spin" />
                    : <span className="w-[7px] h-[7px] rounded-full border border-current opacity-40" />}
                    {STEP_LABELS[s]}
                  </span>
                  {i < arr.length - 1 && <div className={`w-[14px] h-[1px] mx-2 flex-shrink-0 ${done ? "bg-green-300" : "bg-border"}`} />}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {error && !isLoading && (
        <div className="flex items-start gap-12 bg-red-50 border border-red-200 rounded-card p-14">
          <div className="w-[26px] h-[26px] rounded-full bg-red-100 flex items-center justify-center flex-shrink-0 text-red-500 font-bold text-[12px]">!</div>
          <div><p className="text-[13px] font-semibold text-red-700 mb-2">Error en la cerca</p><p className="text-[12px] text-red-600">{error}</p></div>
        </div>
      )}

      {result && !isLoading && (
        <div className="space-y-16">
          <div className="flex items-center gap-8 flex-wrap">
            {modeCfg && <span className={`flex items-center gap-5 px-9 py-4 rounded-pill text-[11px] font-semibold border ${modeCfg.color}`}>{modeCfg.icon}{modeCfg.label}</span>}
            {modeCfg && <span className="text-[11px] text-text-tertiary">{modeCfg.desc}</span>}
            <span className="ml-auto text-[12px] text-text-tertiary font-medium">{result.hits.length} {result.hits.length === 1 ? "intervenció" : "intervencions"}</span>
          </div>
          <div className="rounded-card border border-brand/20 bg-brand-light overflow-hidden shadow-card">
            <div className="flex items-center gap-8 px-16 py-10 bg-brand/8 border-b border-brand/15">
              <Sparkles size={13} className="text-brand" /><span className="text-[11px] font-bold text-brand uppercase tracking-widest">Interpretació IA</span>
            </div>
            <div className="px-16 py-14"><AnswerText text={result.answer} hits={result.hits} /></div>
          </div>
          {result.hits.length > 0 ? (
            <div className="space-y-8">
              <div className="flex items-center gap-8"><span className="w-[3px] h-[12px] rounded-full bg-brand" /><h2 className="text-[11px] font-bold text-text-tertiary uppercase tracking-widest">Fonts · {result.hits.length} intervencions</h2></div>
              <div className="space-y-6">{result.hits.map((hit, i) => <IAHitCard key={hit.id} hit={hit} index={i} />)}</div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-12 py-32 text-center">
              <div className="w-[48px] h-[48px] rounded-full bg-background border border-border flex items-center justify-center"><Search size={20} className="text-text-tertiary/40" /></div>
              <p className="text-[14px] font-semibold text-text-secondary">Sense resultats</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Pàgina principal ─────────────────────────────────────────────────────────

export default function IntervencionPage() {
  const searchParams = useSearchParams();
  const initView = (searchParams.get("view") as IntervencionView) || "totes";
  const [view, setView]           = useState<IntervencionView>(initView);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-[calc(100vh-56px)] lg:h-screen overflow-hidden relative">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-[35] bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <IntervencionsSidebar
        activeView={view}
        onViewChange={(v) => { setView(v); setSidebarOpen(false); }}
        mobileOpen={sidebarOpen}
        onMobileClose={() => setSidebarOpen(false)}
      />

      {/* Content area */}
      <div className="flex flex-col flex-1 min-w-0 overflow-y-auto">
        {/* Mobile header with menu toggle */}
        <div className="flex items-center gap-10 px-16 py-12 border-b border-border lg:hidden">
          <button onClick={() => setSidebarOpen(true)} className="p-6 rounded-small text-text-secondary hover:text-text-primary hover:bg-background transition-colors">
            <Menu size={18} />
          </button>
          <h1 className="text-[15px] font-semibold text-text-primary">Intervencions</h1>
        </div>

        <div className="px-16 py-20 lg:px-32 lg:py-28">
          {view === "totes"     && <ViewTotes onSwitchToIA={() => setView("cerca-ia")} />}
          {view === "calendari" && <ViewCalendari />}
          {view === "cerca"     && <ViewCerca />}
          {view === "cerca-ia"  && <ViewCercaIA />}
        </div>
      </div>
    </div>
  );
}
