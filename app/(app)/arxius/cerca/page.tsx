"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search, BrainCircuit, ArrowLeft, X, Loader2, AlertTriangle, ChevronRight, Globe, Home,
  SearchX, Filter, TextSearch,
} from "lucide-react";
import Link from "next/link";
import { DriveIcon } from "@/components/drive/DriveIcon";
import { VigilaCercaButton } from "@/components/drive/DriveVigilanciesManager";
import { DesaColleccioButton } from "@/components/drive/DriveColleccioEditor";
import { categorizeMime } from "@/components/drive/DriveQuotaBar";
import { EmptyState, btn } from "@/components/drive/preview/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { shortTypeLabel } from "@/lib/drive-file-types";

/** Estil del ressaltat (<em>) de Meilisearch */
const HIGHLIGHT = "[&_em]:not-italic [&_em]:font-semibold [&_em]:text-text-primary [&_em]:bg-amber-100 [&_em]:rounded-[3px] [&_em]:px-[2px] [&_em]:[box-decoration-break:clone]";

type ScopeFilter = "all" | "personal" | "comu";
const SCOPE_FILTERS: { id: ScopeFilter; label: string }[] = [
  { id: "all", label: "Tot" },
  { id: "personal", label: "Meus" },
  { id: "comu", label: "Espai Comú" },
];

type KindFilter = "all" | "folders" | "docs" | "images" | "media" | "other";
const KIND_FILTERS: { id: KindFilter; label: string }[] = [
  { id: "all", label: "Tots els tipus" },
  { id: "docs", label: "Documents" },
  { id: "images", label: "Imatges" },
  { id: "media", label: "Vídeo i àudio" },
  { id: "folders", label: "Carpetes" },
  { id: "other", label: "Altres" },
];

interface SearchResult {
  id: string;
  nom: string;
  tipus: string;
  mimetype?: string | null;
  resumIA?: string | null;
  ownerId?: string | null;
  esCompartit?: boolean;
  _formatted?: { nom?: string; textExtret?: string; resumIA?: string };
}

/** Sanititza el HTML de highlight de Meilisearch: només permet <em> per al ressaltat. */
function sanitizeHighlight(html: string): string {
  // Es talla ABANS d'escapar per no partir entitats (&amp;) ni etiquetes <em> ja escapades
  return html
    .slice(0, 300)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/&lt;em&gt;/g, "<em>")
    .replace(/&lt;\/em&gt;/g, "</em>");
}

function formatHighlight(html?: string): React.ReactNode {
  if (!html) return null;
  return <span dangerouslySetInnerHTML={{ __html: sanitizeHighlight(html) }} />;
}

export default function DriveCercaPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const urlQuery = searchParams.get("q") ?? "";
  const urlSemantic = searchParams.get("semantic") === "true";
  const [query, setQuery] = useState(urlQuery);
  const [semantic, setSemantic] = useState(urlSemantic);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Terme de la darrera cerca executada (per al missatge "Cap resultat"; no el text que s'està escrivint)
  const [searchedQuery, setSearchedQuery] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  // Filtres locals sobre els resultats (no canvien la cerca)
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [kind, setKind] = useState<KindFilter>("all");

  const doSearch = useCallback(async (q: string, sem: boolean) => {
    abortRef.current?.abort();
    if (!q.trim()) { setResults([]); setTotal(0); setSearchedQuery(""); setLoading(false); return; }
    // Cancel·la la cerca anterior: una resposta lenta (p.ex. semàntica) no ha de sobreescriure la nova
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ q: q.trim(), semantic: sem ? "true" : "false" });
      const res = await fetch(`/api/drive/search?${params}`, { signal: ctrl.signal });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        setResults([]); setTotal(0);
        setError(d?.error ?? "Error en la cerca");
      } else {
        const data = await res.json();
        const hits: SearchResult[] = Array.isArray(data.hits) ? data.hits.filter(Boolean) : [];
        setResults(hits);
        setTotal(typeof data.total === "number" ? data.total : hits.length);
      }
      setSearchedQuery(q.trim());
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setResults([]); setTotal(0);
      setError("Error de connexió");
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }, []);

  // L'URL és la font de veritat: q i semantic → cerca (un sol punt d'entrada, sense doble petició)
  useEffect(() => {
    setQuery(urlQuery);
    setSemantic(urlSemantic);
    setScope("all");
    setKind("all");
    doSearch(urlQuery, urlSemantic);
  }, [urlQuery, urlSemantic, doSearch]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function pushSearch(q: string, sem: boolean) {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (sem) params.set("semantic", "true");
    const qs = params.toString();
    // Si l'URL no canvia (mateixa cerca), es força la repetició manualment
    if (q.trim() === urlQuery && sem === urlSemantic) doSearch(q, sem);
    else router.replace(`/arxius/cerca${qs ? `?${qs}` : ""}`);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    pushSearch(query, semantic);
  }

  const scopeCounts = {
    all: results.length,
    personal: results.filter((r) => !r.esCompartit).length,
    comu: results.filter((r) => r.esCompartit).length,
  };
  const visible = results.filter((r) => {
    if (scope === "personal" && r.esCompartit) return false;
    if (scope === "comu" && !r.esCompartit) return false;
    if (kind !== "all") {
      if (kind === "folders") return r.tipus === "CARPETA";
      if (r.tipus === "CARPETA") return false;
      return categorizeMime(r.mimetype) === kind;
    }
    return true;
  });
  const kindCounts = KIND_FILTERS.map((k) => ({
    ...k,
    count: k.id === "all" ? results.length
      : k.id === "folders" ? results.filter((r) => r.tipus === "CARPETA").length
      : results.filter((r) => r.tipus !== "CARPETA" && categorizeMime(r.mimetype) === k.id).length,
  })).filter((k) => k.id === "all" || k.count > 0 || kind === k.id);

  return (
    <div className="max-w-[760px] space-y-20">
      <div>
        <Link
          href="/arxius"
          className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary transition-colors mb-6 rounded-small"
        >
          <ArrowLeft size={14} /> Tornar als arxius
        </Link>
        <h1 className="text-page-title text-text-primary">Cerca d&apos;arxius</h1>
        <p className="text-[13px] text-text-secondary mt-4">Cerca per nom, contingut o resum IA a tots els teus arxius i a l&apos;Espai Comú.</p>
      </div>

      {/* Formulari */}
      <form onSubmit={handleSubmit} role="search" className="space-y-12">
        <div className="flex items-center gap-8 pl-14 pr-6 py-6 bg-surface border border-border rounded-card shadow-card focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15 transition-all">
          <Search size={17} className="text-text-tertiary shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={semantic ? "Descriu el que busques, p.ex. «acta del ple sobre pressupostos»" : "Cerca per nom, contingut, resum IA…"}
            aria-label="Cerca d'arxius"
            className="flex-1 min-w-0 min-h-[40px] bg-transparent text-[15px] text-text-primary outline-none placeholder:text-text-tertiary [&::-webkit-search-cancel-button]:hidden focus-visible:!outline-none"
            autoFocus
          />
          {query && (
            <button
              type="button"
              onClick={() => { setQuery(""); pushSearch("", semantic); }}
              aria-label="Esborrar la cerca"
              className={btn.icon}
            >
              <X size={15} />
            </button>
          )}
          <button type="submit" className={`${btn.primary} shrink-0`}>
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            <span className="hidden sm:inline">Cercar</span>
          </button>
        </div>

        {/* Mode de cerca */}
        <div className="flex flex-wrap items-center gap-8">
          <div role="radiogroup" aria-label="Mode de cerca" className="inline-flex p-3 bg-surface border border-border rounded-small">
            {([
              { id: false, label: "Paraules clau", icon: <TextSearch size={13} /> },
              { id: true, label: "Semàntica (IA)", icon: <BrainCircuit size={13} /> },
            ] as const).map((m) => {
              const active = semantic === m.id;
              return (
                <button
                  key={String(m.id)}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    if (semantic === m.id) return;
                    setSemantic(m.id);
                    // Canviar el mode re-executa la cerca actual
                    if (query.trim()) pushSearch(query, m.id);
                  }}
                  className={`inline-flex items-center gap-6 min-h-[34px] px-12 rounded-[6px] text-[12px] font-medium transition-all ${
                    active ? "bg-brand text-white shadow-sm" : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {m.icon} {m.label}
                </button>
              );
            })}
          </div>
          <VigilaCercaButton consulta={searchedQuery} filtres={{ scope, kind }} />
          <DesaColleccioButton q={searchedQuery} semantic={semantic} kind={kind} scope={scope} />
          {semantic && (
            <span className="text-[12px] text-text-secondary">Troba documents relacionats encara que no continguin les paraules exactes.</span>
          )}
        </div>
      </form>

      {error && (
        <div role="alert" className="flex items-start gap-8 px-12 py-10 bg-red-50 border border-red-100 rounded-small text-[13px] text-red-800">
          <AlertTriangle size={15} className="shrink-0 mt-[1px]" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => doSearch(urlQuery, urlSemantic)} className="text-[12px] font-semibold underline underline-offset-2 hover:no-underline shrink-0">
            Reintentar
          </button>
        </div>
      )}

      {/* Resultats */}
      {loading ? (
        <div className="space-y-8" aria-busy="true" aria-label="Cercant">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-start gap-12 p-16 bg-surface border border-border rounded-card shadow-card">
              <Skeleton className="w-[40px] h-[40px] shrink-0" />
              <div className="flex-1 space-y-8 pt-2">
                <Skeleton className="h-[14px] w-2/5" />
                <Skeleton className="h-[11px] w-full" />
                <Skeleton className="h-[11px] w-3/4" />
              </div>
            </div>
          ))}
        </div>
      ) : results.length > 0 ? (
        <div className="space-y-12">
          {/* Filtres */}
          <div className="flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] text-text-secondary" aria-live="polite">
              <span className="font-semibold text-text-primary tabular-nums">{total.toLocaleString("ca")}</span> resultat{total !== 1 ? "s" : ""} per «{searchedQuery}»
              {visible.length !== results.length && <span> · es mostren {visible.length}</span>}
            </p>
            <div role="radiogroup" aria-label="Ubicació" className="inline-flex p-3 bg-surface border border-border rounded-small self-start">
              {SCOPE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={scope === f.id}
                  onClick={() => setScope(f.id)}
                  className={`inline-flex items-center gap-4 min-h-[30px] px-10 rounded-[6px] text-[12px] font-medium transition-colors ${
                    scope === f.id ? "bg-background text-text-primary shadow-card" : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {f.label}
                  <span className="text-[10px] tabular-nums text-text-tertiary">{scopeCounts[f.id]}</span>
                </button>
              ))}
            </div>
          </div>
          {kindCounts.length > 2 && (
            <div className="flex gap-6 overflow-x-auto hide-scrollbar -mx-4 px-4" role="radiogroup" aria-label="Tipus">
              {kindCounts.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === k.id}
                  onClick={() => setKind(k.id)}
                  className={`inline-flex items-center gap-6 shrink-0 min-h-[32px] px-12 rounded-pill border text-[12px] font-medium transition-colors ${
                    kind === k.id
                      ? "border-brand bg-brand-light text-brand"
                      : "border-border bg-surface text-text-secondary hover:border-text-tertiary hover:text-text-primary"
                  }`}
                >
                  {k.label}
                  <span className={`text-[10px] tabular-nums ${kind === k.id ? "text-brand/70" : "text-text-tertiary"}`}>{k.count}</span>
                </button>
              ))}
            </div>
          )}

          {visible.length === 0 ? (
            <div className="bg-surface border border-dashed border-border rounded-card">
              <EmptyState
                compact
                icon={<Filter size={20} />}
                title="Cap resultat amb aquests filtres"
                action={<button type="button" onClick={() => { setScope("all"); setKind("all"); }} className={btn.secondary}>Treure filtres</button>}
              />
            </div>
          ) : (
            <ul className="space-y-8">
              {visible.map((result) => {
                const snippet = result._formatted?.resumIA || result._formatted?.textExtret;
                const fromSummary = !!result._formatted?.resumIA;
                return (
                  <li key={result.id}>
                    <Link
                      href={`/arxius?obrir=${encodeURIComponent(result.id)}`}
                      className="group flex items-start gap-12 p-14 sm:p-16 bg-surface border border-border rounded-card shadow-card hover:shadow-card-hover hover:border-text-tertiary transition-all"
                    >
                      <span className="w-[40px] h-[40px] rounded-small bg-background border border-border flex items-center justify-center shrink-0">
                        <DriveIcon tipus={result.tipus as "FITXER" | "CARPETA"} mimetype={result.mimetype} nom={result.nom} size={20} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-[14px] font-semibold text-text-primary truncate group-hover:text-brand transition-colors ${HIGHLIGHT}`}
                          dangerouslySetInnerHTML={{
                            __html: sanitizeHighlight(result._formatted?.nom ?? result.nom),
                          }}
                        />
                        {snippet && (
                          <p className={`text-[13px] text-text-secondary mt-4 line-clamp-2 leading-relaxed ${HIGHLIGHT}`}>
                            {fromSummary && <BrainCircuit size={12} className="inline -mt-[2px] mr-4 text-brand/70" aria-label="Resum IA" />}
                            {formatHighlight(snippet)}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-6 mt-8">
                          <span className="inline-flex items-center gap-4 text-[11px] font-medium text-text-secondary bg-background border border-border px-6 py-[1px] rounded-pill">
                            {result.esCompartit ? <Globe size={10} /> : <Home size={10} />}
                            {result.esCompartit ? "Espai Comú" : "Els meus arxius"}
                          </span>
                          {result.tipus !== "CARPETA" && (
                            <span className="text-[10px] font-semibold tracking-[0.5px] text-text-tertiary">
                              {shortTypeLabel(result.mimetype, result.nom)}
                            </span>
                          )}
                        </div>
                      </div>
                      <ChevronRight size={16} className="text-text-tertiary group-hover:text-brand group-hover:translate-x-[2px] transition-all shrink-0 mt-12" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : searchedQuery && !error ? (
        <div className="bg-surface border border-border rounded-card shadow-card">
          <EmptyState
            icon={<SearchX size={24} />}
            title={`Cap resultat per «${searchedQuery}»`}
            description={semantic
              ? "Prova amb una descripció diferent o amb la cerca per paraules clau."
              : "Revisa l'ortografia o prova la cerca semàntica per trobar documents relacionats."}
            action={!semantic ? (
              <button type="button" onClick={() => { setSemantic(true); pushSearch(query || searchedQuery, true); }} className={btn.secondary}>
                <BrainCircuit size={14} /> Provar la cerca semàntica
              </button>
            ) : undefined}
          />
        </div>
      ) : !error ? (
        <div className="bg-surface border border-dashed border-border rounded-card">
          <EmptyState
            icon={<Search size={24} />}
            title="Què estàs buscant?"
            description="Escriu un nom de fitxer, una paraula del contingut o un tema. La cerca semàntica entén el significat, no només les paraules."
          />
        </div>
      ) : null}
    </div>
  );
}
