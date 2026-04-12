"use client";

import { useState, useEffect } from "react";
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
  return html
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/&lt;em&gt;/g, "<em>")
    .replace(/&lt;\/em&gt;/g, "</em>")
    .slice(0, 300);
}

function formatHighlight(html?: string): React.ReactNode {
  if (!html) return null;
  return <span dangerouslySetInnerHTML={{ __html: sanitizeHighlight(html) }} />;
}

export default function DriveCercaPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [semantic, setSemantic] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = searchParams.get("q") ?? "";
    setQuery(q);
    if (q) doSearch(q, semantic);
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  async function doSearch(q: string, sem: boolean) {
    if (!q.trim()) { setResults([]); setTotal(0); return; }
    setLoading(true);
    try {
      const params = new URLSearchParams({ q, semantic: sem ? "true" : "false" });
      const res = await fetch(`/api/drive/search?${params}`);
      if (res.ok) {
        const data = await res.json();
        setResults(data.hits ?? []);
        setTotal(data.total ?? 0);
      }
    } finally { setLoading(false); }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    router.push(`/arxius/cerca?q=${encodeURIComponent(query)}`);
    doSearch(query, semantic);
  }

  return (
    <div className="max-w-2xl space-y-24">
      <div className="flex items-center gap-12">
        <Link href="/arxius" className="text-text-tertiary hover:text-text-primary transition-colors">
          <ArrowLeft size={18} />
        </Link>
        <h1 className="text-page-title">Cerca d'Arxius</h1>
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
            className="flex-1 bg-transparent text-[14px] outline-none placeholder:text-text-tertiary"
            autoFocus
          />
        </div>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-8 cursor-pointer">
            <input
              type="checkbox"
              checked={semantic}
              onChange={(e) => { setSemantic(e.target.checked); }}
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
                href="/arxius"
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
      ) : query && !loading ? (
        <p className="text-[13px] text-text-tertiary italic">Cap resultat per "{query}"</p>
      ) : null}
    </div>
  );
}
