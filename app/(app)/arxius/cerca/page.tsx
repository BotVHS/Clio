"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, BrainCircuit, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { DriveIcon } from "@/components/drive/DriveIcon";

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

  return (
    <div className="max-w-2xl space-y-24">
      <div className="flex items-center gap-12">
        <Link href="/arxius" aria-label="Tornar als arxius" className="text-text-tertiary hover:text-text-primary transition-colors">
          <ArrowLeft size={18} />
        </Link>
        <h1 className="text-page-title">Cerca d&apos;Arxius</h1>
      </div>

      {/* Formulari */}
      <form onSubmit={handleSubmit} className="space-y-12">
        <div className="flex items-center gap-8 px-12 py-8 bg-surface border border-border rounded-card">
          <Search size={16} className="text-text-tertiary shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca per nom, contingut, resum IA..."
            aria-label="Cerca d'arxius"
            className="flex-1 bg-transparent text-[14px] outline-none placeholder:text-text-tertiary"
            autoFocus
          />
        </div>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-8 cursor-pointer">
            <input
              type="checkbox"
              checked={semantic}
              onChange={(e) => {
                setSemantic(e.target.checked);
                // Canviar el mode re-executa la cerca actual
                if (query.trim()) pushSearch(query, e.target.checked);
              }}
              className="accent-brand"
            />
            <BrainCircuit size={14} className="text-text-tertiary" />
            <span className="text-[13px] text-text-secondary">Cerca semàntica (IA)</span>
          </label>
          <button type="submit" className="text-[13px] px-16 py-8 bg-brand text-white rounded-card hover:bg-brand-hover transition-colors">
            Cercar
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="p-12 bg-red-50 border border-red-200 rounded-card text-[13px] text-red-600">{error}</div>
      )}

      {/* Resultats */}
      {loading ? (
        <div className="space-y-8">
          {[1, 2, 3].map((i) => <div key={i} className="h-[64px] bg-surface border border-border rounded-card animate-pulse" />)}
        </div>
      ) : results.length > 0 ? (
        <>
          <p className="text-[12px] text-text-tertiary">{total} resultat{total !== 1 ? "s" : ""}</p>
          <div className="space-y-8">
            {results.map((result) => (
              <Link
                key={result.id}
                href={`/arxius?obrir=${encodeURIComponent(result.id)}`}
                className="flex items-start gap-12 p-16 bg-surface border border-border rounded-card hover:border-text-tertiary transition-colors"
              >
                <DriveIcon tipus={result.tipus as "FITXER" | "CARPETA"} mimetype={result.mimetype} size={20} />
                <div className="min-w-0 flex-1">
                  <p
                    className="text-[14px] font-medium text-text-primary"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeHighlight(result._formatted?.nom ?? result.nom),
                    }}
                  />
                  {result._formatted?.resumIA && (
                    <p className="text-[12px] text-text-tertiary mt-4 line-clamp-2">
                      {formatHighlight(result._formatted.resumIA)}
                    </p>
                  )}
                  {result._formatted?.textExtret && !result._formatted?.resumIA && (
                    <p className="text-[12px] text-text-tertiary mt-4 line-clamp-2">
                      {formatHighlight(result._formatted.textExtret)}
                    </p>
                  )}
                  {result.esCompartit && (
                    <span className="text-[10px] bg-background border border-border px-6 py-1 rounded-pill text-text-tertiary mt-6 inline-block">Espai Comú</span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </>
      ) : searchedQuery && !error ? (
        <p className="text-[13px] text-text-tertiary italic">Cap resultat per &quot;{searchedQuery}&quot;</p>
      ) : null}
    </div>
  );
}
