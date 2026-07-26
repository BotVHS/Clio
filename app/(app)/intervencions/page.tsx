"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "next/navigation";
import {
  Search, SlidersHorizontal, Sparkles, X, ChevronLeft, ChevronRight,
  Brain, Zap, FileText, Loader2, History, Trash2, ChevronDown, ChevronUp,
  Info, Menu, FileCheck, Clock, CheckCircle, XCircle, Plus, TrendingUp,
  CalendarDays, MessageSquareText, Layers,
} from "lucide-react";
import { IntervencionsSidebar, type IntervencionView } from "@/components/intervencions/IntervencionsSidebar";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { PreviewableLink } from "@/components/ui/PreviewableLink";
import { useCerca, useComissions, useIntervencions, useIntervencionsByMonth, usePropostesResolucio, useDeletePropostaResolucio, useActivitatStats } from "@/lib/hooks";
import type { SearchResult, IntervencioWithRelations, PropostaResolucioListItem } from "@/lib/types";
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

const ESTAT_CONFIG: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  PRESENTADA: { label: "Presentada", icon: Clock,       color: "text-amber-600 bg-amber-50 border-amber-200" },
  APROVADA:   { label: "Aprovada",   icon: CheckCircle, color: "text-green-600 bg-green-50 border-green-200" },
  REBUTJADA:  { label: "Rebutjada",  icon: XCircle,     color: "text-red-600 bg-red-50 border-red-200" },
  PENDENT:    { label: "Pendent",    icon: FileCheck,   color: "text-blue-600 bg-blue-50 border-blue-200" },
};

const DAYS_CA   = ["Dl", "Dt", "Dc", "Dj", "Dv", "Ds", "Dg"];
const MONTHS_CA = ["Gener", "Febrer", "Març", "Abril", "Maig", "Juny", "Juliol", "Agost", "Setembre", "Octubre", "Novembre", "Desembre"];

function formatShortDate(ts: number) {
  return new Date(ts * 1000).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}
function formatShortDateStr(d: string | Date) {
  return new Date(d).toLocaleDateString("ca-ES", { day: "numeric", month: "short" });
}

// ─── Vista TOTES ──────────────────────────────────────────────────────────────

function ViewTotes({ onSwitchToIA }: { onSwitchToIA: () => void }) {
  const [query, setQuery]               = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [showFilters, setShowFilters]   = useState(false);
  const [filters, setFilters]           = useState<Record<string, string>>({});
  const [docTypeFilter, setDocTypeFilter] = useState<"" | "intervencio" | "proposta_resolucio">("");
  const { data: comissions }            = useComissions();
  const debounceRef                     = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleQueryChange = useCallback((value: string) => {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedQuery(value), 250);
  }, []);

  const searchFilters = useMemo(() => {
    const f: Record<string, string> = { ...filters };
    if (docTypeFilter) f.docType = docTypeFilter;
    return f;
  }, [filters, docTypeFilter]);

  const { data: searchData, isLoading: searchLoading, isFetching: searchFetching } = useCerca(debouncedQuery, searchFilters);
  const { data: listData, isLoading: listLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useIntervencions();
  const allIntervencions = listData?.pages?.flatMap((p) => p.items) || [];

  const activeFilterCount = Object.values(filters).filter(Boolean).length + (docTypeFilter ? 1 : 0);
  const updateFilter = (key: string, value: string) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  };

  const isSearchMode = debouncedQuery.length > 0 || activeFilterCount > 0;

  // Stats globals (totals reals de la BD, no només la primera pàgina)
  const { data: stats } = useActivitatStats();
  const intervencionsCount = stats?.intervencions;
  const propostesCount = stats?.propostes;

  return (
    <div className="space-y-20 max-w-3xl">
      {/* ─── Hero header ───────────────────────────────────────────────────── */}
      <div className="space-y-12">
        <div className="flex items-end justify-between gap-12 flex-wrap">
          <div className="space-y-4">
            <h1 className="text-[26px] font-bold text-text-primary tracking-tight leading-none">
              Activitat parlamentària
            </h1>
            <p className="text-[13px] text-text-secondary">
              Intervencions i propostes de resolució — totes en un sol lloc
            </p>
          </div>
          <button
            onClick={onSwitchToIA}
            className="group relative overflow-hidden flex items-center gap-8 pl-12 pr-16 py-9 rounded-card bg-gradient-to-r from-brand to-brand-hover text-white text-[13px] font-semibold shadow-card-md hover:shadow-card-lg transition-all"
          >
            <span className="absolute inset-0 bg-white/0 group-hover:bg-white/10 transition-colors" />
            <div className="relative w-[24px] h-[24px] rounded-card bg-white/15 flex items-center justify-center">
              <Sparkles size={12} className="text-white" />
            </div>
            <span className="relative">Cerca amb IA</span>
          </button>
        </div>

        {/* Stats strip */}
        <div className="grid grid-cols-2 gap-10">
          <button
            onClick={() => setDocTypeFilter(docTypeFilter === "intervencio" ? "" : "intervencio")}
            className={`group text-left p-12 rounded-card border transition-all shadow-card hover:shadow-card-hover ${
              docTypeFilter === "intervencio"
                ? "border-brand bg-brand-light"
                : "border-border bg-surface hover:border-brand/30"
            }`}
          >
            <div className="flex items-center gap-10">
              <div className={`w-[34px] h-[34px] rounded-card flex items-center justify-center transition-colors ${
                docTypeFilter === "intervencio" ? "bg-brand text-white" : "bg-brand-light text-brand group-hover:bg-brand group-hover:text-white"
              }`}>
                <MessageSquareText size={15} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-text-tertiary">Intervencions</p>
                <p className="text-[18px] font-bold text-text-primary leading-tight tabular-nums">{intervencionsCount ?? "—"}</p>
              </div>
            </div>
          </button>
          <button
            onClick={() => setDocTypeFilter(docTypeFilter === "proposta_resolucio" ? "" : "proposta_resolucio")}
            className={`group text-left p-12 rounded-card border transition-all shadow-card hover:shadow-card-hover ${
              docTypeFilter === "proposta_resolucio"
                ? "border-violet-400 bg-violet-50"
                : "border-border bg-surface hover:border-violet-300"
            }`}
          >
            <div className="flex items-center gap-10">
              <div className={`w-[34px] h-[34px] rounded-card flex items-center justify-center transition-colors ${
                docTypeFilter === "proposta_resolucio" ? "bg-violet-500 text-white" : "bg-violet-50 text-violet-600 group-hover:bg-violet-500 group-hover:text-white"
              }`}>
                <FileCheck size={15} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-text-tertiary">Propostes Resolució</p>
                <p className="text-[18px] font-bold text-text-primary leading-tight tabular-nums">{propostesCount ?? "—"}</p>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* ─── Barra de cerca ─────────────────────────────────────────────────── */}
      <div className="space-y-10">
        <div className="flex gap-8 items-stretch">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-14 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Cerca per tema, polític, número PR..."
              className="w-full pl-40 pr-36 py-12 bg-surface border border-border rounded-card text-[14px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-brand shadow-card focus:shadow-card-hover transition-all"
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

          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-6 px-12 py-9 rounded-card border text-[13px] font-medium shadow-card transition-all ${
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
        </div>

        {/* Segmented control: tipus document */}
        <div className="inline-flex items-center bg-surface border border-border rounded-card overflow-hidden shadow-card p-[3px]">
          {([
            { v: "", label: "Tot", icon: Layers },
            { v: "intervencio", label: "Intervencions", icon: MessageSquareText },
            { v: "proposta_resolucio", label: "Propostes", icon: FileCheck },
          ] as const).map(({ v, label, icon: Icon }) => (
            <button
              key={v || "tot"}
              onClick={() => setDocTypeFilter(v as "" | "intervencio" | "proposta_resolucio")}
              className={`flex items-center gap-5 px-12 py-6 rounded-small text-[12px] font-medium transition-all ${
                docTypeFilter === v
                  ? v === "proposta_resolucio"
                    ? "bg-violet-500 text-white shadow-sm"
                    : "bg-brand text-white shadow-sm"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              <Icon size={11} />
              {label}
            </button>
          ))}
        </div>

        {showFilters && (
          <div className="p-14 bg-surface border border-border rounded-card space-y-12 shadow-card">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
              {docTypeFilter !== "proposta_resolucio" && (
                <>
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
                    <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Tipus intervenció</label>
                    <select
                      value={filters.tipusIntervencio || ""}
                      onChange={(e) => updateFilter("tipusIntervencio", e.target.value)}
                      className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-brand"
                    >
                      <option value="">Tots</option>
                      {TIPUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                </>
              )}
            </div>
            {activeFilterCount > 0 && (
              <button onClick={() => { setFilters({}); setDocTypeFilter(""); }} className="text-[12px] text-text-secondary underline">
                Esborrar filtres
              </button>
            )}
          </div>
        )}
      </div>

      {/* ─── Resultats ─────────────────────────────────────────────────────── */}
      {isSearchMode ? (
        <div className="space-y-10">
          {debouncedQuery && (
            <div className="flex items-center justify-between gap-12">
              <p className="text-[13px] text-text-secondary">
                {searchLoading || searchFetching
                  ? <span className="flex items-center gap-6"><Loader2 size={12} className="animate-spin text-brand" />Cercant...</span>
                  : searchData ? (
                    <>
                      <span className="font-semibold text-text-primary tabular-nums">{searchData.total}</span>
                      {" "}resultat{searchData.total !== 1 ? "s" : ""} per a
                      <span className="ml-4 px-6 py-[2px] rounded-small bg-brand-light text-brand font-medium">&ldquo;{debouncedQuery}&rdquo;</span>
                    </>
                  ) : ""}
              </p>
            </div>
          )}
          {searchLoading ? (
            <div className="space-y-8"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
          ) : searchData?.hits?.length ? (
            <div className="space-y-8">
              {searchData.hits.map((hit: SearchResult) => (
                <SearchHitCard key={hit.id} hit={hit} comissions={comissions} />
              ))}
            </div>
          ) : !searchLoading && debouncedQuery ? (
            <EmptyState
              icon={Search}
              title="Cap resultat"
              description={<>per a <span className="font-medium text-text-primary">&ldquo;{debouncedQuery}&rdquo;</span>. Prova amb un altre terme o revisa els filtres.</>}
            />
          ) : null}
        </div>
      ) : docTypeFilter === "proposta_resolucio" ? (
        <PropostesQuickList />
      ) : (
        /* Llista per defecte (intervencions) */
        <div className="space-y-10">
          <SectionHeader
            label="Intervencions recents"
            icon={MessageSquareText}
            color="brand"
            count={allIntervencions.length}
          />
          {listLoading ? (
            <div className="space-y-8"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
          ) : allIntervencions.length > 0 ? (
            <>
              <div className="space-y-8">
                {allIntervencions.map((item) => (
                  <PreviewableLink key={item.id} id={item.id} href={`/intervencio/${item.id}`}>
                    <Card hover className="mb-8 group">
                      <div className="flex items-center gap-6 mb-6 flex-wrap">
                        {item.comissio && <Badge label={item.comissio.nom} color={item.comissio.color} size="sm" />}
                        {item.tipusIntervencio && (
                          <span className="text-[10px] font-semibold px-8 py-[3px] rounded-pill border border-border text-text-tertiary bg-background">
                            {TIPUS_LABELS[item.tipusIntervencio] || ""}
                          </span>
                        )}
                        <span className="text-[12px] text-text-tertiary ml-auto flex items-center gap-4">
                          <CalendarDays size={10} />
                          {formatShortDateStr(String(item.data))}
                        </span>
                      </div>
                      <p className="text-[14px] font-semibold leading-snug text-text-primary group-hover:text-brand transition-colors">{item.politic}</p>
                      {item.resum && <p className="text-[13px] text-text-secondary mt-6 leading-relaxed line-clamp-2">{item.resum}</p>}
                      {item.temesPrincipals?.length > 0 && (
                        <div className="flex gap-4 mt-8 flex-wrap">
                          {item.temesPrincipals.slice(0, 3).map((t: string) => <Badge key={t} label={t} size="sm" />)}
                        </div>
                      )}
                    </Card>
                  </PreviewableLink>
                ))}
              </div>
              {hasNextPage && (
                <button
                  onClick={() => fetchNextPage()}
                  disabled={isFetchingNextPage}
                  className="w-full py-12 text-[13px] font-medium text-text-secondary hover:text-brand border border-border hover:border-brand rounded-card bg-surface hover:bg-brand-light transition-all disabled:opacity-50 flex items-center justify-center gap-6"
                >
                  {isFetchingNextPage ? <><Loader2 size={12} className="animate-spin" />Carregant...</> : <>Carregar més <ChevronDown size={12} /></>}
                </button>
              )}
            </>
          ) : (
            <EmptyState
              icon={MessageSquareText}
              title="Cap intervenció encara"
              description="Quan s'importin o sincronitzin intervencions del Parlament apareixeran aquí."
            />
          )}
        </div>
      )}
    </div>
  );
}

// ─── Helper: Quick PR list for ViewTotes when filter active ───────────────────

function PropostesQuickList() {
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = usePropostesResolucio();
  const items = data?.pages?.flatMap((p) => p.items) || [];

  return (
    <div className="space-y-10">
      <SectionHeader
        label="Propostes de resolució"
        icon={FileCheck}
        color="violet"
        count={items.length}
      />
      {isLoading ? (
        <div className="space-y-8"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
      ) : items.length > 0 ? (
        <>
          <div className="space-y-8">
            {items.map((pr) => <PropostaCard key={pr.id} pr={pr} />)}
          </div>
          {hasNextPage && (
            <button
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="w-full py-12 text-[13px] font-medium text-text-secondary hover:text-violet-600 border border-border hover:border-violet-300 rounded-card bg-surface hover:bg-violet-50 transition-all disabled:opacity-50 flex items-center justify-center gap-6"
            >
              {isFetchingNextPage ? <><Loader2 size={12} className="animate-spin" />Carregant...</> : <>Carregar més <ChevronDown size={12} /></>}
            </button>
          )}
        </>
      ) : (
        <EmptyState
          icon={FileCheck}
          title="Cap proposta de resolució"
          description="Importa propostes des del panell d'administració → Sistema → Importació Propostes de Resolució."
          tone="violet"
        />
      )}
    </div>
  );
}

// ─── Helper components ────────────────────────────────────────────────────────

function SectionHeader({ label, icon: Icon, color, count }: { label: string; icon: React.ElementType; color: "brand" | "violet"; count?: number }) {
  return (
    <div className="flex items-center gap-10">
      <div className={`w-[26px] h-[26px] rounded-card flex items-center justify-center ${
        color === "violet" ? "bg-violet-50 text-violet-600" : "bg-brand-light text-brand"
      }`}>
        <Icon size={12} />
      </div>
      <h2 className="text-[12px] font-bold tracking-[1px] uppercase text-text-secondary">{label}</h2>
      {count !== undefined && count > 0 && (
        <span className="text-[10px] font-semibold tabular-nums text-text-tertiary bg-background border border-border px-7 py-[2px] rounded-pill">
          {count}
        </span>
      )}
      <div className="flex-1 h-[1px] bg-border" />
    </div>
  );
}

function EmptyState({ icon: Icon, title, description, tone = "neutral" }: {
  icon: React.ElementType;
  title: string;
  description: React.ReactNode;
  tone?: "neutral" | "violet";
}) {
  const colorCls = tone === "violet" ? "bg-violet-50 border-violet-100 text-violet-400" : "bg-background border-border text-text-tertiary";
  return (
    <div className="text-center py-48 space-y-14">
      <div className={`w-[56px] h-[56px] rounded-card border flex items-center justify-center mx-auto ${colorCls}`}>
        <Icon size={22} />
      </div>
      <div className="space-y-4 max-w-md mx-auto">
        <p className="text-[15px] font-semibold text-text-secondary">{title}</p>
        <p className="text-[12px] text-text-tertiary leading-relaxed">{description}</p>
      </div>
    </div>
  );
}

// ─── SearchHitCard (unificada: Intervencions + PRs) ────────────────────────────

function SearchHitCard({ hit, comissions }: { hit: SearchResult; comissions?: { id: string; nom: string; color?: string }[] }) {
  const isPR = hit.docType === "proposta_resolucio";

  if (isPR) {
    const estatCfg = hit.estat ? ESTAT_CONFIG[hit.estat] : null;
    const EstatIcon = estatCfg?.icon;
    return (
      <Link href={`/propostes-resolucio/${hit.id}`}>
        <Card hover className="mb-8 border-l-[3px] border-l-violet-400">
          <div className="flex items-center gap-6 mb-4 flex-wrap">
            <span className="flex items-center gap-4 text-[10px] font-bold px-8 py-[3px] rounded-pill bg-violet-50 border border-violet-200 text-violet-700">
              <FileCheck size={10} />
              Proposta de Resolució
            </span>
            {estatCfg && EstatIcon && (
              <span className={`flex items-center gap-4 text-[10px] font-semibold px-8 py-[3px] rounded-pill border ${estatCfg.color}`}>
                <EstatIcon size={10} />
                {estatCfg.label}
              </span>
            )}
            {hit.numero && <span className="text-[11px] text-text-tertiary font-mono">{hit.numero}</span>}
            <span className="text-[12px] text-text-tertiary ml-auto">{formatShortDate(hit.data)}</span>
          </div>
          <p className="text-[14px] font-semibold leading-snug text-text-primary">
            {hit._formatted?.titol || hit.titol}
          </p>
          {hit.resum && <p className="text-[13px] text-text-secondary mt-4 line-clamp-2">{hit.resum}</p>}
          {hit.temesPrincipals?.length > 0 && (
            <div className="flex gap-4 mt-8 flex-wrap">
              {hit.temesPrincipals.slice(0, 3).map((t: string) => <Badge key={t} label={t} size="sm" />)}
            </div>
          )}
        </Card>
      </Link>
    );
  }

  return (
    <PreviewableLink id={hit.id} href={`/intervencio/${hit.id}`}>
      <Card hover className="mb-8">
        <div className="flex items-center gap-8 mb-4">
          {hit.comissio && <Badge label={hit.comissio} color={comissions?.find((c) => c.nom === hit.comissio)?.color} size="sm" />}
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
  );
}

// ─── Vista PROPOSTES DE RESOLUCIÓ ──────────────────────────────────────────────

const ESTAT_OPTIONS = [
  { value: "", label: "Totes" },
  { value: "PRESENTADA", label: "Presentades" },
  { value: "APROVADA", label: "Aprovades" },
  { value: "REBUTJADA", label: "Rebutjades" },
  { value: "PENDENT", label: "Pendents" },
];

function PropostaCard({ pr }: { pr: PropostaResolucioListItem }) {
  const estatCfg = ESTAT_CONFIG[pr.estat] || ESTAT_CONFIG.PRESENTADA;
  const EstatIcon = estatCfg.icon;
  return (
    <Link href={`/propostes-resolucio/${pr.id}`}>
      <Card hover className="mb-8 border-l-[3px] border-l-violet-400">
        <div className="flex items-center gap-6 mb-6 flex-wrap">
          <span className={`flex items-center gap-4 text-[10px] font-semibold px-8 py-[3px] rounded-pill border ${estatCfg.color}`}>
            <EstatIcon size={10} />
            {estatCfg.label}
          </span>
          {pr.numero && (
            <span className="text-[11px] text-text-tertiary font-mono bg-background px-6 py-[2px] rounded border border-border">
              {pr.numero}
            </span>
          )}
          {pr.legislatura && (
            <span className="text-[10px] text-text-tertiary">Leg. {pr.legislatura}</span>
          )}
          {pr.grupId && (
            <span
              className="flex items-center gap-4 text-[10px] font-semibold px-8 py-[3px] rounded-pill border border-violet-200 text-violet-700 bg-violet-50"
              title={pr.grupTitol ? `Agrupat a: ${pr.grupTitol}` : "Forma part d'un grup de propostes"}
            >
              <Layers size={10} />
              {pr.grupOrdre ? `Proposta ${pr.grupOrdre}` : "Agrupada"}
            </span>
          )}
          <span className="text-[12px] text-text-tertiary ml-auto">{formatShortDateStr(pr.data)}</span>
        </div>
        {pr.grupId && pr.grupTitol && (
          <p className="text-[11px] text-text-tertiary mb-4 flex items-center gap-4 truncate">
            <span className="text-text-tertiary/70">Document:</span>
            <span className="truncate">{pr.grupTitol}</span>
          </p>
        )}
        <p className="text-[14px] font-semibold leading-snug text-text-primary">{pr.titol}</p>
        {pr.resum && <p className="text-[13px] text-text-secondary mt-6 leading-relaxed line-clamp-2">{pr.resum}</p>}
        {pr.temesPrincipals?.length > 0 && (
          <div className="flex gap-4 mt-8 flex-wrap">
            {pr.temesPrincipals.slice(0, 3).map((t: string) => <Badge key={t} label={t} size="sm" />)}
          </div>
        )}
        {!pr.embeddingAt && (
          <p className="text-[10px] text-amber-500 mt-6 flex items-center gap-4">
            <span className="w-[5px] h-[5px] rounded-full bg-amber-400 inline-block" />
            Sense embedding — no apareixerà a Cerca IA
          </p>
        )}
      </Card>
    </Link>
  );
}

function ViewPropostes() {
  const [estat, setEstat] = useState("");
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = usePropostesResolucio(estat || undefined);
  const allPropostes = data?.pages?.flatMap((p) => p.items) || [];

  // Compute counts by estat (only from currently loaded page)
  const estatCounts = useMemo(() => {
    const map: Record<string, number> = {};
    allPropostes.forEach((p) => { map[p.estat] = (map[p.estat] || 0) + 1; });
    return map;
  }, [allPropostes]);

  return (
    <div className="space-y-20 max-w-3xl">
      {/* ─── Hero header ───────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-card bg-gradient-to-br from-violet-500 via-violet-600 to-purple-700 px-24 py-20 shadow-card-md">
        <div className="absolute -top-12 -right-12 w-[140px] h-[140px] rounded-full bg-white/5 pointer-events-none" />
        <div className="absolute -bottom-8 -left-8 w-[80px] h-[80px] rounded-full bg-white/5 pointer-events-none" />
        <div className="relative flex items-center gap-14">
          <div className="w-[44px] h-[44px] rounded-card bg-white/15 backdrop-blur-sm flex items-center justify-center flex-shrink-0">
            <FileCheck size={20} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-[20px] font-bold text-white leading-tight">Propostes de Resolució</h1>
            <p className="text-[12px] text-white/70 mt-3">Documents presentats pel nostre grup al Parlament</p>
          </div>
          <div className="hidden sm:flex flex-col items-end">
            <span className="text-[26px] font-bold text-white leading-none tabular-nums">{allPropostes.length}</span>
            <span className="text-[10px] text-white/60 uppercase tracking-wider mt-2">{allPropostes.length === 1 ? "Proposta" : "Propostes"}</span>
          </div>
        </div>
      </div>

      {/* ─── Filtre d'estat (segmented control) ─────────────────────────────── */}
      <div className="flex gap-6 flex-wrap">
        {ESTAT_OPTIONS.map((opt) => {
          const isActive = estat === opt.value;
          const count = opt.value ? estatCounts[opt.value] : allPropostes.length;
          return (
            <button
              key={opt.value}
              onClick={() => setEstat(opt.value)}
              className={`flex items-center gap-6 px-12 py-7 rounded-card text-[12px] font-medium border transition-all shadow-card ${
                isActive
                  ? "bg-violet-600 text-white border-violet-600 shadow-card-hover"
                  : "bg-surface border-border text-text-secondary hover:border-violet-300 hover:text-violet-700"
              }`}
            >
              {opt.label}
              {count !== undefined && (
                <span className={`text-[10px] font-bold tabular-nums px-6 py-[1px] rounded-pill ${
                  isActive ? "bg-white/20" : "bg-background text-text-tertiary"
                }`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ─── Llista ─────────────────────────────────────────────────────────── */}
      <div className="space-y-10">
        {isLoading ? (
          <div className="space-y-8"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
        ) : allPropostes.length > 0 ? (
          <>
            <SectionHeader
              label={estat ? `${ESTAT_OPTIONS.find((o) => o.value === estat)?.label}` : "Totes les propostes"}
              icon={FileCheck}
              color="violet"
              count={allPropostes.length}
            />
            <div className="space-y-8">
              {allPropostes.map((pr) => <PropostaCard key={pr.id} pr={pr} />)}
            </div>
            {hasNextPage && (
              <button
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="w-full py-12 text-[13px] font-medium text-text-secondary hover:text-violet-600 border border-border hover:border-violet-300 rounded-card bg-surface hover:bg-violet-50 transition-all disabled:opacity-50 flex items-center justify-center gap-6"
              >
                {isFetchingNextPage ? <><Loader2 size={12} className="animate-spin" />Carregant...</> : <>Carregar més <ChevronDown size={12} /></>}
              </button>
            )}
          </>
        ) : (
          <EmptyState
            icon={FileCheck}
            title="Cap proposta de resolució"
            description="Importa propostes des del panell d'administració → Sistema → Importació Propostes de Resolució."
            tone="violet"
          />
        )}
      </div>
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
      {/* Hero header */}
      <div className="space-y-4">
        <h1 className="text-[24px] font-bold text-text-primary tracking-tight leading-none">Calendari d&apos;activitat</h1>
        <p className="text-[12px] text-text-secondary">Intervencions del mes — clica un dia per veure&apos;n el detall</p>
      </div>

      <div className="flex items-center justify-between bg-surface border border-border rounded-card px-10 py-8 shadow-card">
        <button onClick={prevMonth} className="w-[32px] h-[32px] flex items-center justify-center rounded-small text-text-secondary hover:text-text-primary hover:bg-background transition-all">
          <ChevronLeft size={15} />
        </button>
        <h2 className="text-[14px] font-bold text-text-primary tracking-tight">{MONTHS_CA[month - 1]} {year}</h2>
        <button onClick={nextMonth} className="w-[32px] h-[32px] flex items-center justify-center rounded-small text-text-secondary hover:text-text-primary hover:bg-background transition-all">
          <ChevronRight size={15} />
        </button>
      </div>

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
  const [docTypeFilter, setDocTypeFilter] = useState<"" | "intervencio" | "proposta_resolucio">("");
  const { data: comissions }            = useComissions();
  const debounceRef                     = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleQueryChange = useCallback((value: string) => {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedQuery(value), 200);
  }, []);

  const searchFilters = useMemo(() => {
    const f: Record<string, string> = { ...filters };
    if (docTypeFilter) f.docType = docTypeFilter;
    return f;
  }, [filters, docTypeFilter]);

  const { data, isLoading, isFetching } = useCerca(debouncedQuery, searchFilters);
  const activeFilterCount = Object.values(filters).filter(Boolean).length + (docTypeFilter ? 1 : 0);
  const updateFilter = (key: string, value: string) => {
    setFilters((prev) => { const next = { ...prev }; if (value) next[key] = value; else delete next[key]; return next; });
  };

  return (
    <div className="space-y-16 max-w-2xl">
      <div className="relative">
        <Search size={16} className="absolute left-14 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
        <input type="text" value={query} onChange={(e) => handleQueryChange(e.target.value)}
          placeholder="Cerca per tema, polític, text..."
          className="w-full pl-40 pr-40 py-10 bg-surface border border-border rounded-card text-[14px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-brand shadow-card focus:shadow-card-hover transition-all"
          autoFocus />
        {query && (
          <button onClick={() => { setQuery(""); setDebouncedQuery(""); }}
            className="absolute right-12 top-1/2 -translate-y-1/2 w-[22px] h-[22px] flex items-center justify-center rounded-full bg-background text-text-tertiary hover:text-text-primary transition-colors">
            <X size={12} />
          </button>
        )}
      </div>

      {/* Filtre ràpid per tipus */}
      <div className="flex gap-6 flex-wrap">
        {(["", "intervencio", "proposta_resolucio"] as const).map((dt) => (
          <button
            key={dt || "tot"}
            onClick={() => setDocTypeFilter(dt)}
            className={`flex items-center gap-5 px-10 py-[5px] rounded-pill text-[12px] font-medium border transition-all ${
              docTypeFilter === dt
                ? "bg-brand text-white border-brand"
                : "bg-surface border-border text-text-secondary hover:border-text-tertiary"
            }`}
          >
            {dt === "" && "Tots els documents"}
            {dt === "intervencio" && "Intervencions"}
            {dt === "proposta_resolucio" && "Propostes de Resolució"}
          </button>
        ))}
      </div>

      <button onClick={() => setShowFilters(!showFilters)}
        className={`flex items-center gap-8 text-[13px] px-12 py-6 rounded-pill border shadow-card transition-all ${
          showFilters || activeFilterCount > 0 ? "border-brand text-brand bg-brand-light" : "border-border bg-surface text-text-secondary hover:border-text-tertiary"
        }`}>
        <SlidersHorizontal size={13} />
        Filtres addicionals
        {activeFilterCount > 0 && <span className="bg-brand text-white text-[10px] font-bold w-[16px] h-[16px] rounded-full flex items-center justify-center ml-1">{activeFilterCount}</span>}
      </button>

      {showFilters && (
        <div className="space-y-12 p-14 bg-surface border border-border rounded-card">
          {docTypeFilter !== "proposta_resolucio" && (
            <>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Comissió</label>
                <select value={filters.comissio || ""} onChange={(e) => updateFilter("comissio", e.target.value)} className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none">
                  <option value="">Totes</option>
                  {comissions?.map((c) => <option key={c.id} value={c.nom}>{c.nom}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Tipus intervenció</label>
                <select value={filters.tipusIntervencio || ""} onChange={(e) => updateFilter("tipusIntervencio", e.target.value)} className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none">
                  <option value="">Tots</option>
                  {TIPUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </>
          )}
          {activeFilterCount > 0 && <button onClick={() => { setFilters({}); setDocTypeFilter(""); }} className="text-[12px] text-text-secondary underline">Esborrar filtres</button>}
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
            <SearchHitCard key={hit.id} hit={hit} comissions={comissions} />
          ))
        ) : debouncedQuery && !isLoading ? (
          <div className="text-center py-40 space-y-8">
            <Search size={28} className="mx-auto text-text-tertiary opacity-30" />
            <p className="text-text-tertiary text-[14px]">Cap resultat per a &ldquo;{debouncedQuery}&rdquo;</p>
          </div>
        ) : (
          <div className="text-center py-40 space-y-8">
            <Search size={28} className="mx-auto text-text-tertiary opacity-30" />
            <p className="text-text-tertiary text-[14px]">Escriu per cercar intervencions i propostes</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Vista CERCA IA ───────────────────────────────────────────────────────────

interface HitItem {
  id: string;
  docType?: string;
  politic: string | null;
  titol?: string | null;
  data: number;
  resum: string | null;
  tipusIntervencio: string | null;
  comissio: string | null;
  estat?: string | null;
  score?: number | null;
}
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
  searching:     "Cercant documents",
  interpreting:  "Interpretant resultats",
};

/** Renderitza una línia amb markdown bàsic: **bold**, *italic*, `code` */
function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  // Split per **bold**, *italic*, `code` mantenint els delimitadors
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g);
  return parts.map((p, i) => {
    const key = `${keyPrefix}-${i}`;
    if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={key} className="font-semibold text-text-primary">{p.slice(2, -2)}</strong>;
    if (/^\*[^*\n]+\*$/.test(p)) return <em key={key}>{p.slice(1, -1)}</em>;
    if (/^`[^`\n]+`$/.test(p)) return <code key={key} className="px-4 py-[1px] bg-background border border-border rounded text-[12px] font-mono">{p.slice(1, -1)}</code>;
    return <span key={key}>{p}</span>;
  });
}

function AnswerText({ text, hits }: { text: string; hits: HitItem[] }) {
  const byId = new Map(hits.map((h) => [h.id, h]));

  // Primer separem per blocs de [REF:ID], i dins cada bloc de text plano processem línies + markdown
  const segments = text.split(/(\[REF:[^\]]+\])/g);

  return (
    <div className="text-[14px] text-text-primary leading-relaxed space-y-2">
      {segments.map((part, i) => {
        const m = part.match(/^\[REF:([^\]]+)\]$/);
        if (m) {
          const hit = byId.get(m[1]);
          const isPR = hit?.docType === "proposta_resolucio";
          return (
            <Link key={i} href={isPR ? `/propostes-resolucio/${m[1]}` : `/intervencio/${m[1]}`}
              className={`inline-flex items-center gap-4 px-6 py-1 mx-1 rounded-small text-[12px] font-medium transition-colors ${
                isPR
                  ? "bg-violet-50 text-violet-700 border border-violet-200 hover:bg-violet-600 hover:text-white hover:border-violet-600"
                  : "bg-brand-light text-brand hover:bg-brand hover:text-white"
              }`}
              title={hit ? (hit.titol || hit.politic || hit.id) : m[1]}>
              {isPR ? <FileCheck size={10} /> : <Sparkles size={10} />}
              {hit ? (isPR ? ((hit.titol?.slice(0, 30) || "PR") + (hit.titol && hit.titol.length > 30 ? "…" : "")) : hit.politic?.split(" ").slice(-1)[0] || "→") : "→"}
            </Link>
          );
        }
        // Text pla amb markdown — separem per línies i detectem bullets
        const lines = part.split("\n");
        return (
          <span key={i}>
            {lines.map((line, j) => {
              const trimmed = line.trimStart();
              const isBullet = /^[•·\-*]\s+/.test(trimmed);
              const lineContent = isBullet ? trimmed.replace(/^[•·\-*]\s+/, "") : line;
              return (
                <span key={`${i}-${j}`} className={isBullet ? "flex gap-8 my-2" : ""}>
                  {isBullet && <span className="text-brand flex-shrink-0 mt-[2px]">•</span>}
                  <span className={isBullet ? "flex-1" : ""}>
                    {renderInlineMarkdown(lineContent, `${i}-${j}`)}
                  </span>
                  {!isBullet && j < lines.length - 1 && <br />}
                </span>
              );
            })}
          </span>
        );
      })}
    </div>
  );
}

function IAHitCard({ hit, index }: { hit: HitItem; index: number }) {
  const isPR = hit.docType === "proposta_resolucio";
  const estatCfg = isPR && hit.estat ? ESTAT_CONFIG[hit.estat] : null;
  const inner = (
    <div className={`group flex gap-12 bg-surface border rounded-card p-14 hover:shadow-card-hover transition-all duration-150 ${
        isPR ? "border-l-[3px] border-l-violet-400 border-border hover:border-violet-300" : "border-border hover:border-brand"
      }`}>
        <div className={`flex-shrink-0 w-[26px] h-[26px] rounded-full border flex items-center justify-center text-[11px] font-bold transition-all mt-[2px] ${
          isPR
            ? "bg-violet-50 border-violet-200 text-violet-600 group-hover:bg-violet-600 group-hover:border-violet-600 group-hover:text-white"
            : "bg-background border-border text-text-tertiary group-hover:bg-brand group-hover:border-brand group-hover:text-white"
        }`}>
          {index + 1}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-6 mb-6 flex-wrap">
            {isPR ? (
              <>
                <span className="px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-violet-200 text-violet-700 bg-violet-50 flex items-center gap-4">
                  <FileCheck size={9} />Proposta de Resolució
                </span>
                {estatCfg && <span className={`px-7 py-[3px] rounded-pill text-[10px] font-semibold border ${estatCfg.color}`}>{estatCfg.label}</span>}
              </>
            ) : (
              <>
                {hit.tipusIntervencio && <span className="px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-brand/30 text-brand bg-brand-light">{TIPUS_LABELS[hit.tipusIntervencio] || hit.tipusIntervencio}</span>}
                {hit.comissio && <span className="px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-border text-text-tertiary bg-background">{hit.comissio}</span>}
              </>
            )}
            {hit.score != null && hit.score > 0 && <span className="ml-auto flex items-center gap-4 px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-green-200 text-green-700 bg-green-50">{Math.round(hit.score * 100)}%</span>}
          </div>
          <p className="text-[13px] font-semibold text-text-primary group-hover:text-brand transition-colors leading-snug">
            {isPR ? hit.titol : hit.politic}
          </p>
          {hit.resum && <p className="text-[12px] text-text-secondary mt-4 line-clamp-2 leading-relaxed">{hit.resum}</p>}
          {hit.data > 0 && <p className="text-[11px] text-text-tertiary mt-6">{new Date(hit.data * 1000).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" })}</p>}
        </div>
      </div>
  );

  if (isPR) {
    return <Link href={`/propostes-resolucio/${hit.id}`}>{inner}</Link>;
  }
  return <PreviewableLink id={hit.id} href={`/intervencio/${hit.id}`}>{inner}</PreviewableLink>;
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

  const totalDocs = result?.hits.length ?? 0;
  const prCount = result?.hits.filter((h) => h.docType === "proposta_resolucio").length ?? 0;
  const intervCount = totalDocs - prCount;

  return (
    <div className="space-y-16 max-w-2xl">
      <div className="relative overflow-hidden rounded-card bg-brand px-20 py-16 shadow-card-md">
        <div className="absolute -top-10 -right-10 w-[80px] h-[80px] rounded-full bg-white/5 pointer-events-none" />
        <div className="flex items-center gap-12">
          <div className="w-[32px] h-[32px] rounded-card bg-white/15 flex items-center justify-center flex-shrink-0"><Brain size={15} className="text-white" /></div>
          <div>
            <h2 className="text-[15px] font-bold text-white leading-none">Cerca amb Intel·ligència Artificial</h2>
            <p className="text-[11px] text-white/50 mt-2">Intervencions · Propostes de Resolució · Cerca per significat</p>
          </div>
        </div>
      </div>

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
            <p><span className="font-semibold text-text-primary">Automàtic: </span>Usa embeddings semàntics si disponibles, combinat amb cerca full-text. Cerca entre intervencions i propostes de resolució.</p>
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
            <div className="ml-auto flex items-center gap-8 text-[12px] text-text-tertiary">
              {intervCount > 0 && <span className="flex items-center gap-4"><FileText size={11} />{intervCount} interv.</span>}
              {prCount > 0 && <span className="flex items-center gap-4 text-violet-600"><FileCheck size={11} />{prCount} prop.</span>}
            </div>
          </div>
          <div className="rounded-card border border-brand/20 bg-brand-light overflow-hidden shadow-card">
            <div className="flex items-center gap-8 px-16 py-10 bg-brand/8 border-b border-brand/15">
              <Sparkles size={13} className="text-brand" /><span className="text-[11px] font-bold text-brand uppercase tracking-widest">Interpretació IA</span>
            </div>
            <div className="px-16 py-14"><AnswerText text={result.answer} hits={result.hits} /></div>
          </div>
          {result.hits.length > 0 ? (
            <div className="space-y-8">
              <div className="flex items-center gap-8"><span className="w-[3px] h-[12px] rounded-full bg-brand" /><h2 className="text-[11px] font-bold text-text-tertiary uppercase tracking-widest">Fonts · {result.hits.length} documents</h2></div>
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

  const PAGE_TITLES: Record<IntervencionView, string> = {
    totes: "Intervencions",
    calendari: "Calendari",
    propostes: "Propostes de Resolució",
    cerca: "Cerca",
    "cerca-ia": "Cerca IA",
  };

  return (
    <div className="flex h-[calc(100vh-56px)] lg:h-screen overflow-hidden relative">
      {sidebarOpen && (
        <div className="fixed inset-0 z-[35] bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <IntervencionsSidebar
        activeView={view}
        onViewChange={(v) => { setView(v); setSidebarOpen(false); }}
        mobileOpen={sidebarOpen}
        onMobileClose={() => setSidebarOpen(false)}
      />

      <div className="flex flex-col flex-1 min-w-0 overflow-y-auto">
        <div className="flex items-center gap-10 px-16 py-12 border-b border-border lg:hidden">
          <button onClick={() => setSidebarOpen(true)} className="p-6 rounded-small text-text-secondary hover:text-text-primary hover:bg-background transition-colors">
            <Menu size={18} />
          </button>
          <h1 className="text-[15px] font-semibold text-text-primary">{PAGE_TITLES[view]}</h1>
        </div>

        <div className="px-16 py-20 lg:px-32 lg:py-28">
          {view === "totes"     && <ViewTotes onSwitchToIA={() => setView("cerca-ia")} />}
          {view === "calendari" && <ViewCalendari />}
          {view === "propostes" && <ViewPropostes />}
          {view === "cerca"     && <ViewCerca />}
          {view === "cerca-ia"  && <ViewCercaIA />}
        </div>
      </div>
    </div>
  );
}
