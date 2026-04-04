"use client";

import { useState, useEffect } from "react";
import { Sparkles, History, Trash2, ChevronDown, ChevronUp, Loader2, Brain, Search, Zap, FileText, Info } from "lucide-react";
import Link from "next/link";
import { PreviewableLink } from "@/components/ui/PreviewableLink";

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

type Step = "understanding" | "embedding" | "searching" | "interpreting" | null;
type ForceMode = "auto" | "semantic" | "keyword";

interface QueryUnderstanding {
  intent: string;
  topics: string[];
  politics: string[];
  searchQuery: string;
}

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

function HitCard({ hit, index }: { hit: HitItem; index: number }) {
  return (
    <PreviewableLink id={hit.id} href={`/intervencio/${hit.id}`}>
      <div className="group flex gap-12 bg-surface border border-border rounded-card p-14 hover:border-brand hover:shadow-card-hover transition-all duration-150">
        <div className="flex-shrink-0 w-[26px] h-[26px] rounded-full bg-background border border-border flex items-center justify-center text-[11px] font-bold text-text-tertiary group-hover:bg-brand group-hover:border-brand group-hover:text-white transition-all duration-150 mt-[2px]">
          {index + 1}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-6 mb-6 flex-wrap">
            {hit.tipusIntervencio && (
              <span className="px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-brand/30 text-brand bg-brand-light">
                {TIPUS_LABELS[hit.tipusIntervencio] || hit.tipusIntervencio}
              </span>
            )}
            {hit.comissio && (
              <span className="px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-border text-text-tertiary bg-background">
                {hit.comissio}
              </span>
            )}
            {hit.score != null && hit.score > 0 && (
              <span className="ml-auto flex items-center gap-4 px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-green-200 text-green-700 bg-green-50">
                {Math.round(hit.score * 100)}%
              </span>
            )}
          </div>
          <p className="text-[13px] font-semibold text-text-primary group-hover:text-brand transition-colors duration-150 leading-snug">
            {hit.politic}
          </p>
          {hit.resum && (
            <p className="text-[12px] text-text-secondary mt-4 line-clamp-2 leading-relaxed">{hit.resum}</p>
          )}
          {hit.data > 0 && (
            <p className="text-[11px] text-text-tertiary mt-6">{formatDate(hit.data)}</p>
          )}
        </div>
      </div>
    </PreviewableLink>
  );
}

const MODE_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode; desc: string }> = {
  hybrid: {
    label: "Híbrida",
    color: "border-brand text-brand bg-brand-light",
    icon: <Zap size={11} />,
    desc: "Semàntica + full-text",
  },
  semantic: {
    label: "Semàntica",
    color: "border-purple-300 text-purple-700 bg-purple-50",
    icon: <Brain size={11} />,
    desc: "Per similitud d'embeddings",
  },
  keyword: {
    label: "Full-text",
    color: "border-border text-text-secondary bg-background",
    icon: <Search size={11} />,
    desc: "Per paraules clau",
  },
  none: {
    label: "Sense resultats",
    color: "border-border text-text-tertiary bg-background",
    icon: <FileText size={11} />,
    desc: "Cap resultat",
  },
};

const FORCE_MODE_OPTIONS: { value: ForceMode; label: string; icon: React.ReactNode; tip: string }[] = [
  {
    value: "auto",
    label: "Automàtic",
    icon: <Zap size={12} />,
    tip: "Usa la millor estratègia disponible (híbrida si hi ha embeddings)",
  },
  {
    value: "semantic",
    label: "Semàntic",
    icon: <Brain size={12} />,
    tip: "Cerca per similitud de conceptes (requereix embeddings generats)",
  },
  {
    value: "keyword",
    label: "Full-text",
    icon: <Search size={12} />,
    tip: "Cerca ràpida per paraules clau exactes",
  },
];

const STEP_LABELS: Record<NonNullable<Step>, string> = {
  understanding: "Entenent la consulta",
  embedding: "Generant embedding semàntic",
  searching: "Cercant intervencions",
  interpreting: "Interpretant resultats",
};

function ProgressIndicator({ step, stepMsg }: { step: Step; stepMsg: string }) {
  const steps: NonNullable<Step>[] = ["understanding", "embedding", "searching", "interpreting"];
  return (
    <div className="bg-surface border border-border rounded-card overflow-hidden shadow-card">
      <div className="px-16 py-12 bg-brand-light border-b border-brand/15 flex items-center gap-10">
        <Loader2 size={15} className="text-brand animate-spin flex-shrink-0" />
        <p className="text-[13px] font-semibold text-brand leading-tight">{stepMsg}</p>
      </div>
      <div className="px-16 py-12 flex items-center gap-0">
        {steps.map((s, i) => {
          const idx = steps.indexOf(step!);
          const done = i < idx;
          const active = i === idx;
          return (
            <div key={s} className="flex items-center">
              <span className={`flex items-center gap-5 px-10 py-5 rounded-pill text-[11px] font-semibold border transition-all ${
                done   ? "border-green-300 text-green-600 bg-green-50"
                : active ? "border-brand text-brand bg-brand-light"
                : "border-border text-text-tertiary bg-background"
              }`}>
                {done ? (
                  <svg width="10" height="8" viewBox="0 0 10 8" fill="none"><path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                ) : active ? (
                  <Loader2 size={10} className="animate-spin" />
                ) : (
                  <span className="w-[8px] h-[8px] rounded-full border border-current opacity-40" />
                )}
                {STEP_LABELS[s]}
              </span>
              {i < steps.length - 1 && (
                <div className={`w-[16px] h-[1px] mx-3 flex-shrink-0 ${done ? "bg-green-300" : "bg-border"}`} />
              )}
            </div>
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
    <div className="border border-border rounded-card overflow-hidden shadow-card">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center justify-between w-full px-14 py-11 bg-surface hover:bg-background transition-colors duration-150"
      >
        <span className="flex items-center gap-8 text-[13px] font-medium text-text-secondary">
          <History size={14} className="text-text-tertiary" />
          Consultes anteriors
        </span>
        {open ? <ChevronUp size={13} className="text-text-tertiary" /> : <ChevronDown size={13} className="text-text-tertiary" />}
      </button>

      {open && (
        <div className="border-t border-border">
          {items === null ? (
            <div className="p-16 text-center text-[13px] text-text-tertiary">Carregant...</div>
          ) : items.length === 0 ? (
            <div className="py-24 flex flex-col items-center gap-8 text-center">
              <History size={22} className="text-text-tertiary/30" />
              <p className="text-[13px] text-text-tertiary">Cap consulta desada</p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-border max-h-[280px] overflow-y-auto">
                {items.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => onRestore(item)}
                    className="w-full text-left px-14 py-11 hover:bg-background transition-colors duration-150 group"
                  >
                    <p className="text-[13px] text-text-primary font-medium truncate group-hover:text-brand transition-colors">{item.query}</p>
                    <p className="text-[11px] text-text-tertiary mt-2">
                      {new Date(item.createdAt).toLocaleDateString("ca-ES", {
                        day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
                      })}
                    </p>
                  </button>
                ))}
              </div>
              <div className="border-t border-border px-14 py-9 flex justify-end">
                <button
                  onClick={handleClear}
                  disabled={clearing}
                  className="flex items-center gap-6 text-[12px] text-text-tertiary hover:text-red-500 transition-colors"
                >
                  <Trash2 size={11} />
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
  const [forceMode, setForceMode] = useState<ForceMode>("auto");
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<Step>(null);
  const [stepMsg, setStepMsg] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [understood, setUnderstood] = useState<QueryUnderstanding | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showModeInfo, setShowModeInfo] = useState(false);

  function handleRestore(item: HistorialItem) {
    setResult({ hits: item.hits, answer: item.answer, mode: "keyword" });
    setQuery(item.query);
    setUnderstood(null);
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
    setUnderstood(null);
    setError(null);
    setStep("understanding");
    setStepMsg("Entenent la consulta...");

    try {
      const res = await fetch("/api/cerca-ia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed, forceMode }),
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
            } else if (msg.type === "understood") {
              setUnderstood({
                intent: msg.intent || "",
                topics: msg.topics || [],
                politics: msg.politics || [],
                searchQuery: msg.searchQuery || "",
              });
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

  const modeCfg = result ? (MODE_CONFIG[result.mode] || MODE_CONFIG.keyword) : null;
  const selectedForceCfg = FORCE_MODE_OPTIONS.find((m) => m.value === forceMode)!;

  return (
    <div className="space-y-16 max-w-2xl">
      {/* Header */}
      <div className="relative overflow-hidden rounded-card bg-brand px-20 py-18 shadow-card-md">
        <div className="absolute -top-10 -right-10 w-[100px] h-[100px] rounded-full bg-white/5 pointer-events-none" />
        <div className="flex items-center gap-12">
          <div className="w-[36px] h-[36px] rounded-card bg-white/15 flex items-center justify-center flex-shrink-0">
            <Brain size={17} className="text-white" />
          </div>
          <div>
            <h1 className="text-[17px] font-bold text-white leading-none">Cerca amb Intel·ligència Artificial</h1>
            <p className="text-[11px] text-white/50 mt-3">Cerca per significat · Full-text · Interpretació IA</p>
          </div>
        </div>
      </div>

      {/* Search form + mode picker */}
      <form onSubmit={handleSearch}>
        {/* Textarea */}
        <div className="rounded-t-card border border-border shadow-card overflow-hidden focus-within:border-brand focus-within:shadow-card-hover transition-all duration-150">
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Pregunta en llengua natural: "Quan hem parlat de medi ambient?"`}
            rows={2}
            className="w-full px-14 py-12 bg-surface text-[14px] text-text-primary placeholder:text-text-tertiary outline-none resize-none"
            disabled={isLoading}
          />
          <div className="flex items-center justify-between px-12 py-8 bg-background border-t border-border rounded-b-card">
            <p className="text-[11px] text-text-tertiary hidden sm:block">⌘ + Enter per cercar</p>
            <button
              type="submit"
              disabled={isLoading || !query.trim()}
              className="flex items-center gap-6 px-16 py-7 bg-brand text-white text-[13px] font-semibold rounded-small hover:bg-brand-hover active:scale-[0.97] transition-all duration-150 disabled:opacity-40 disabled:pointer-events-none ml-auto shadow-sm"
            >
              {isLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              {isLoading ? "Processant..." : "Cercar"}
            </button>
          </div>
        </div>

        {/* Mode picker */}
        <div className="flex items-center gap-0 mt-8">
          <div className="flex items-center border border-border rounded-card overflow-hidden bg-surface shadow-card">
            {FORCE_MODE_OPTIONS.map((opt, i) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setForceMode(opt.value)}
                title={opt.tip}
                className={`flex items-center gap-6 px-12 py-7 text-[12px] font-medium transition-all duration-150 ${
                  i > 0 ? "border-l border-border" : ""
                } ${
                  forceMode === opt.value
                    ? "bg-brand text-white"
                    : "text-text-secondary hover:text-text-primary hover:bg-background"
                }`}
              >
                {opt.icon}
                <span className="hidden sm:inline">{opt.label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowModeInfo((v) => !v)}
            className="ml-8 w-[28px] h-[28px] rounded-full border border-border bg-surface flex items-center justify-center text-text-tertiary hover:text-brand hover:border-brand transition-colors duration-150 shadow-card flex-shrink-0"
            title="Informació sobre els modes de cerca"
          >
            <Info size={12} />
          </button>
        </div>

        {/* Mode info tooltip */}
        {showModeInfo && (
          <div className="mt-8 p-12 bg-surface border border-border rounded-card shadow-card text-[12px] text-text-secondary space-y-6">
            <p className="flex items-start gap-8"><span className="font-semibold text-text-primary flex-shrink-0 w-[70px]">Automàtic</span> Usa embeddings semàntics si estan disponibles, combinat amb cerca full-text per a millors resultats.</p>
            <p className="flex items-start gap-8"><span className="font-semibold text-text-primary flex-shrink-0 w-[70px]">Semàntic</span> Cerca exclusivament per similitud de concepte. Requereix que les intervencions tinguin embeddings generats.</p>
            <p className="flex items-start gap-8"><span className="font-semibold text-text-primary flex-shrink-0 w-[70px]">Full-text</span> Cerca ràpida per paraules clau. No requereix embeddings, però és menys precisa semànticament.</p>
          </div>
        )}
      </form>

      {/* Historial */}
      {!isLoading && <HistorialPanel onRestore={handleRestore} />}

      {/* Progress */}
      {isLoading && step && <ProgressIndicator step={step} stepMsg={stepMsg} />}

      {/* Error */}
      {error && !isLoading && (
        <div className="flex items-start gap-12 bg-red-50 border border-red-200 rounded-card p-14">
          <div className="w-[28px] h-[28px] rounded-full bg-red-100 flex items-center justify-center flex-shrink-0 text-red-500 font-bold text-[13px]">!</div>
          <div>
            <p className="text-[13px] font-semibold text-red-700 mb-2">Error en la cerca</p>
            <p className="text-[12px] text-red-600">{error}</p>
          </div>
        </div>
      )}

      {/* Results */}
      {result && !isLoading && (
        <div className="space-y-16">
          {/* Status bar */}
          <div className="flex items-center gap-8 flex-wrap">
            {modeCfg && (
              <span className={`flex items-center gap-5 px-9 py-4 rounded-pill text-[11px] font-semibold border ${modeCfg.color}`}>
                {modeCfg.icon}
                {modeCfg.label}
              </span>
            )}
            {modeCfg && <span className="text-[11px] text-text-tertiary">{modeCfg.desc}</span>}
            <span className="ml-auto text-[12px] text-text-tertiary font-medium">
              {result.hits.length} {result.hits.length === 1 ? "intervenció" : "intervencions"}
            </span>
          </div>

          {/* Query understanding context */}
          {understood && (
            <div className="rounded-card border border-border bg-surface shadow-card overflow-hidden">
              <div className="flex items-center gap-8 px-14 py-9 bg-background border-b border-border">
                <Brain size={12} className="text-text-tertiary" />
                <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-widest">Consulta interpretada</span>
              </div>
              <div className="px-14 py-12 space-y-10">
                {understood.intent && (
                  <p className="text-[13px] text-text-secondary italic leading-snug">&ldquo;{understood.intent}&rdquo;</p>
                )}
                <div className="flex flex-wrap gap-6">
                  {understood.politics.map((p) => (
                    <span key={p} className="flex items-center gap-4 px-8 py-[3px] rounded-pill text-[11px] font-semibold bg-brand-light border border-brand/30 text-brand">
                      {p}
                    </span>
                  ))}
                  {understood.topics.map((t) => (
                    <span key={t} className="px-8 py-[3px] rounded-pill text-[11px] font-medium bg-background border border-border text-text-secondary">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* AI Answer */}
          <div className="rounded-card border border-brand/20 bg-brand-light overflow-hidden shadow-card">
            <div className="flex items-center gap-8 px-16 py-10 bg-brand/8 border-b border-brand/15">
              <Sparkles size={13} className="text-brand" />
              <span className="text-[11px] font-bold text-brand uppercase tracking-widest">Interpretació IA</span>
            </div>
            <div className="px-16 py-14">
              <AnswerText text={result.answer} hits={result.hits} />
            </div>
          </div>

          {/* Source list */}
          {result.hits.length > 0 ? (
            <div className="space-y-8">
              <div className="flex items-center gap-8">
                <span className="w-[3px] h-[12px] rounded-full bg-brand flex-shrink-0" />
                <h2 className="text-[11px] font-bold text-text-tertiary uppercase tracking-widest">
                  Fonts · {result.hits.length} intervencions
                </h2>
              </div>
              <div className="space-y-6">
                {result.hits.map((hit, i) => <HitCard key={hit.id} hit={hit} index={i} />)}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-12 py-32 text-center">
              <div className="w-[52px] h-[52px] rounded-full bg-background border border-border flex items-center justify-center">
                <Search size={22} className="text-text-tertiary/40" />
              </div>
              <div>
                <p className="text-[14px] font-semibold text-text-secondary mb-3">Sense resultats</p>
                <p className="text-[12px] text-text-tertiary">Prova amb altres paraules o canvia el mode de cerca.</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
