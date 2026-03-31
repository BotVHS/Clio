"use client";

import { useState, useEffect } from "react";
import { Sparkles, History, Trash2, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import Link from "next/link";

interface HitItem {
  id: string;
  politic: string;
  data: number;
  resum: string | null;
  tipusIntervencio: string | null;
  comissio: string | null;
  score?: number | null;
}

interface SearchResult {
  hits: HitItem[];
  answer: string;
  mode: "hybrid" | "semantic" | "keyword" | "none";
}

interface HistorialItem {
  id: string;
  query: string;
  answer: string;
  hits: HitItem[];
  createdAt: string;
}

type Step = "embedding" | "searching" | "interpreting" | null;

function formatDate(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleDateString("ca-ES", {
    day: "numeric", month: "short", year: "numeric",
  });
}

const TIPUS_LABELS: Record<string, string> = {
  PREGUNTA_GOVERN: "Pregunta al Govern",
  RESPOSTA_GOVERN: "Resposta del Govern",
  DEFENSA_PROPOSICIO: "Defensa de proposició",
  POSICIONAMENT: "Posicionament",
  COMPAREIXENCA_EXPOSICIO: "Compareixença",
  SESSIO_INFORMATIVA: "Sessió informativa",
  PROPOSTA_RESOLUCIO: "Proposta de resolució",
  DEBAT_GENERAL: "Debat general",
};

/** Renders AI answer, converting [REF:id] into inline links */
function AnswerText({ text, hits }: { text: string; hits: HitItem[] }) {
  const byId = new Map(hits.map((h) => [h.id, h]));
  const parts = text.split(/(\[REF:[^\]]+\])/g);

  return (
    <div className="text-[14px] text-text-primary leading-relaxed">
      {parts.map((part, i) => {
        const m = part.match(/^\[REF:([^\]]+)\]$/);
        if (m) {
          const id = m[1];
          const hit = byId.get(id);
          return (
            <Link
              key={i}
              href={`/intervencio/${id}`}
              className="inline-flex items-center gap-4 px-6 py-1 mx-1 rounded-small bg-brand-light text-brand text-[12px] font-medium hover:bg-brand hover:text-white transition-colors"
              title={hit ? `${hit.politic}${hit.resum ? " — " + hit.resum : ""}` : id}
            >
              <Sparkles size={10} />
              {hit ? hit.politic.split(" ").slice(-1)[0] : "→"}
            </Link>
          );
        }
        return (
          <span key={i}>
            {part.split("\n").map((line, j, arr) => (
              <span key={j}>{line}{j < arr.length - 1 && <br />}</span>
            ))}
          </span>
        );
      })}
    </div>
  );
}

function HitCard({ hit }: { hit: HitItem }) {
  return (
    <Link href={`/intervencio/${hit.id}`}>
      <div className="bg-surface border border-border rounded-card p-16 hover:border-text-tertiary transition-colors">
        <div className="flex items-center gap-8 mb-6 flex-wrap">
          {hit.comissio && (
            <span className="px-8 py-2 rounded-pill text-[11px] font-semibold border border-border text-text-secondary bg-background">
              {hit.comissio}
            </span>
          )}
          {hit.tipusIntervencio && (
            <span className="px-8 py-2 rounded-pill text-[11px] font-semibold border border-brand text-brand bg-brand-light">
              {TIPUS_LABELS[hit.tipusIntervencio] || hit.tipusIntervencio}
            </span>
          )}
          <span className="text-[12px] text-text-tertiary ml-auto">{hit.data ? formatDate(hit.data) : ""}</span>
        </div>
        <p className="text-[14px] font-medium text-text-primary">{hit.politic}</p>
        {hit.resum && <p className="text-[13px] text-text-secondary mt-4 line-clamp-2">{hit.resum}</p>}
      </div>
    </Link>
  );
}

const MODE_LABELS: Record<string, string> = {
  hybrid: "Híbrida (semàntica + full-text)",
  semantic: "Semàntica (embeddings)",
  keyword: "Full-text",
  none: "Sense resultats",
};

const MODE_COLORS: Record<string, string> = {
  hybrid: "border-brand text-brand bg-brand-light",
  semantic: "border-purple-300 text-purple-700 bg-purple-50",
  keyword: "border-border text-text-secondary bg-background",
  none: "border-border text-text-tertiary bg-background",
};

function ProgressIndicator({ step, stepMsg }: { step: Step; stepMsg: string }) {
  const steps: Step[] = ["embedding", "searching", "interpreting"];
  return (
    <div className="bg-surface border border-border rounded-card p-20 space-y-16">
      <div className="flex items-center gap-10">
        <Loader2 size={16} className="text-brand animate-spin" />
        <span className="text-[14px] text-text-primary font-medium">{stepMsg}</span>
      </div>

      <div className="flex items-center gap-8 flex-wrap">
        {steps.map((s, i) => {
          const idx = steps.indexOf(step!);
          const done = i < idx;
          const active = i === idx;
          return (
            <span
              key={s}
              className={`px-10 py-4 rounded-pill text-[11px] font-semibold border transition-colors ${
                done ? "border-green-300 text-green-600 bg-green-50"
                : active ? "border-brand text-brand bg-brand-light"
                : "border-border text-text-tertiary"
              }`}
            >
              {i + 1}. {s === "embedding" ? "Embedding" : s === "searching" ? "Cerca" : "Interpretació"}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function HistorialPanel({ onRestore }: { onRestore: (item: HistorialItem) => void }) {
  const [items, setItems] = useState<HistorialItem[] | null>(null);
  const [open, setOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  async function load() {
    const res = await fetch("/api/cerca-ia/historial");
    if (res.ok) setItems(await res.json());
  }

  useEffect(() => { if (open && items === null) load(); }, [open]);

  async function handleClear() {
    setClearing(true);
    await fetch("/api/cerca-ia/historial", { method: "DELETE" });
    setItems([]);
    setClearing(false);
  }

  return (
    <div className="border border-border rounded-card overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center justify-between w-full px-16 py-12 bg-surface hover:bg-background transition-colors"
      >
        <span className="flex items-center gap-8 text-[13px] font-medium text-text-secondary">
          <History size={14} />
          Consultes anteriors
        </span>
        {open ? <ChevronUp size={14} className="text-text-tertiary" /> : <ChevronDown size={14} className="text-text-tertiary" />}
      </button>

      {open && (
        <div className="border-t border-border">
          {items === null ? (
            <div className="p-16 text-center text-[13px] text-text-tertiary">Carregant...</div>
          ) : items.length === 0 ? (
            <div className="p-16 text-center text-[13px] text-text-tertiary">Cap consulta desada</div>
          ) : (
            <>
              <div className="divide-y divide-border max-h-[300px] overflow-y-auto">
                {items.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => onRestore(item)}
                    className="w-full text-left px-16 py-12 hover:bg-background transition-colors group"
                  >
                    <p className="text-[13px] text-text-primary font-medium truncate group-hover:text-brand">{item.query}</p>
                    <p className="text-[11px] text-text-tertiary mt-1">
                      {new Date(item.createdAt).toLocaleDateString("ca-ES", {
                        day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
                      })}
                    </p>
                  </button>
                ))}
              </div>
              <div className="border-t border-border px-16 py-10 flex justify-end">
                <button
                  onClick={handleClear}
                  disabled={clearing}
                  className="flex items-center gap-6 text-[12px] text-text-tertiary hover:text-red-500 transition-colors"
                >
                  <Trash2 size={12} />
                  Esborrar historial
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function CercaIAPage() {
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<Step>(null);
  const [stepMsg, setStepMsg] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleRestore(item: HistorialItem) {
    setResult({ hits: item.hits, answer: item.answer, mode: "keyword" });
    setQuery(item.query);
    setError(null);
    setStep(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSearch(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isLoading) return;

    setIsLoading(true);
    setResult(null);
    setError(null);
    setStep("embedding");
    setStepMsg("Generant embedding semàntic de la consulta...");

    try {
      const res = await fetch("/api/cerca-ia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error || `Error ${res.status}`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === "step") {
              setStep(msg.step);
              setStepMsg(msg.msg || msg.step);
            } else if (msg.type === "done") {
              setResult({ hits: msg.hits, answer: msg.answer, mode: msg.mode || "keyword" });
              setStep(null);
            } else if (msg.type === "error") {
              setError(msg.msg || "Error desconegut");
              setStep(null);
            }
          } catch { /* malformed line */ }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de connexió");
      setStep(null);
    } finally {
      setIsLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSearch();
  }

  return (
    <div className="space-y-24">
      {/* Header */}
      <div className="relative overflow-hidden rounded-card bg-brand px-20 py-18 shadow-card-md">
        <div className="absolute -top-10 -right-10 w-[100px] h-[100px] rounded-full bg-white/5 pointer-events-none" />
        <h1 className="text-[20px] font-bold text-white flex items-center gap-10 leading-none mb-6">
          <Sparkles size={18} className="text-white/70" />
          Cerca amb IA
        </h1>
        <p className="text-[12px] text-white/55 leading-relaxed">
          Cerca semàntica per embeddings · full-text · interpretació IA
        </p>
      </div>

      {/* Search form */}
      <form onSubmit={handleSearch} className="space-y-0">
        <div className="relative">
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Pregunta en llengua natural: "Quan hem parlat de sanitat?"`}
            rows={2}
            className="w-full px-16 py-12 bg-surface border border-border rounded-t-card text-[14px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-brand shadow-card transition-all resize-none"
            disabled={isLoading}
          />
          <div className="flex items-center justify-between px-16 py-10 bg-surface border border-t-0 border-border rounded-b-card shadow-card">
            <p className="text-[11px] text-text-tertiary">⌘ + Enter per cercar</p>
            <button
              type="submit"
              disabled={isLoading || !query.trim()}
              className="flex items-center gap-6 px-16 py-7 bg-brand text-white text-[13px] font-medium rounded-small hover:bg-brand-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              {isLoading ? "Processant..." : "Cercar"}
            </button>
          </div>
        </div>
      </form>

      {/* Historial */}
      {!isLoading && <HistorialPanel onRestore={handleRestore} />}

      {/* Progress */}
      {isLoading && step && (
        <ProgressIndicator step={step} stepMsg={stepMsg} />
      )}

      {/* Error */}
      {error && !isLoading && (
        <div className="bg-surface border border-border rounded-card p-16">
          <p className="text-[14px] text-text-secondary">{error}</p>
        </div>
      )}

      {/* Results */}
      {result && !isLoading && (
        <div className="space-y-24">
          {/* Mode badge */}
          <div className="flex items-center gap-8">
            <span className={`px-10 py-4 rounded-pill text-[11px] font-semibold border ${MODE_COLORS[result.mode] || MODE_COLORS.keyword}`}>
              {MODE_LABELS[result.mode] || result.mode}
            </span>
            <span className="text-[12px] text-text-tertiary">{result.hits.length} intervencions trobades</span>
          </div>

          {/* AI Answer */}
          <div className="bg-surface border border-border rounded-card p-20">
            <div className="flex items-center gap-8 mb-16">
              <Sparkles size={16} className="text-brand" />
              <span className="text-[13px] font-semibold text-brand uppercase tracking-wide">Resposta de la IA</span>
            </div>
            <AnswerText text={result.answer} hits={result.hits} />
          </div>

          {/* Source interventions */}
          {result.hits.length > 0 && (
            <div className="space-y-12">
              <h2 className="text-[13px] font-semibold text-text-tertiary uppercase tracking-wide">
                Fonts
              </h2>
              <div className="space-y-8">
                {result.hits.map((hit) => <HitCard key={hit.id} hit={hit} />)}
              </div>
            </div>
          )}

          {result.hits.length === 0 && (
            <p className="text-center text-text-tertiary text-[14px] py-16">
              No s&apos;han trobat intervencions relacionades.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
