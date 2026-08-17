"use client";

import { useState } from "react";
import Link from "next/link";
import { Sparkles, Brain, Loader2, Mic, FileText, BookOpen, Zap, Share2 } from "lucide-react";

interface HitItem {
  id: string;
  docType: "intervencio" | "proposta_resolucio" | "coneixement" | "post_social";
  politic: string | null;
  titol: string | null;
  data: number;
  resum: string | null;
  tipusIntervencio: string | null;
  tipusConeixement: string | null;
  comissio: string | null;
  estat: string | null;
  score: number | null;
}

interface IAResult {
  hits: HitItem[];
  answer: string;
  mode: string;
}

type Step = "understanding" | "embedding" | "searching" | "interpreting" | null;

const STEP_LABELS: Record<NonNullable<Step>, string> = {
  understanding: "Entenent la consulta",
  embedding: "Generant embedding semàntic",
  searching: "Cercant documents",
  interpreting: "Interpretant resultats",
};

const DOC_META: Record<HitItem["docType"], { label: string; icon: typeof Mic; url: (id: string) => string; badge: string }> = {
  intervencio: { label: "Intervenció", icon: Mic, url: (id) => `/intervencio/${id}`, badge: "bg-brand-light text-brand border-brand/30" },
  proposta_resolucio: { label: "Proposta de Resolució", icon: FileText, url: (id) => `/propostes-resolucio/${id}`, badge: "bg-violet-50 text-violet-700 border-violet-200" },
  coneixement: { label: "Base de Coneixement", icon: BookOpen, url: (id) => `/coneixement/${id}`, badge: "bg-amber-50 text-amber-700 border-amber-200" },
  post_social: { label: "Xarxes Socials", icon: Share2, url: () => `/xarxes-socials`, badge: "bg-sky-50 text-sky-700 border-sky-200" },
};

/** Renderitza una línia amb markdown bàsic: **bold**, *italic*, `code` */
function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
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
  const segments = text.split(/(\[REF:[^\]]+\])/g);

  return (
    <div className="text-[14px] text-text-primary leading-relaxed space-y-2">
      {segments.map((part, i) => {
        const m = part.match(/^\[REF:([^\]]+)\]$/);
        if (m) {
          const hit = byId.get(m[1]);
          const meta = hit ? DOC_META[hit.docType] : DOC_META.intervencio;
          const Icon = meta.icon;
          const label = hit ? (hit.titol ? hit.titol.slice(0, 30) + (hit.titol.length > 30 ? "…" : "") : hit.politic?.split(" ").slice(-1)[0] || "→") : "→";
          return (
            <Link key={i} href={meta.url(m[1])}
              className={`inline-flex items-center gap-4 px-6 py-1 mx-1 rounded-small text-[12px] font-medium border transition-colors hover:opacity-80 ${meta.badge}`}
              title={hit ? (hit.titol || hit.politic || hit.id) : m[1]}>
              <Icon size={10} />{label}
            </Link>
          );
        }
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
                  <span className={isBullet ? "flex-1" : ""}>{renderInlineMarkdown(lineContent, `${i}-${j}`)}</span>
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
  const meta = DOC_META[hit.docType];
  const Icon = meta.icon;
  const title = hit.docType === "intervencio" ? hit.politic : hit.titol;
  return (
    <Link href={meta.url(hit.id)}>
      <div className="group flex gap-12 bg-surface border border-border rounded-card p-14 hover:shadow-card-hover hover:border-brand transition-all duration-150">
        <div className="flex-shrink-0 w-[26px] h-[26px] rounded-full border border-border bg-background flex items-center justify-center text-[11px] font-bold text-text-tertiary group-hover:bg-brand group-hover:border-brand group-hover:text-white transition-all mt-[2px]">
          {index + 1}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-6 mb-6 flex-wrap">
            <span className={`px-7 py-[3px] rounded-pill text-[10px] font-semibold border flex items-center gap-4 ${meta.badge}`}>
              <Icon size={9} />{meta.label}
            </span>
            {hit.comissio && <span className="px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-border text-text-tertiary bg-background">{hit.comissio}</span>}
            {hit.score != null && hit.score > 0 && <span className="ml-auto flex items-center gap-4 px-7 py-[3px] rounded-pill text-[10px] font-semibold border border-green-200 text-green-700 bg-green-50">{Math.round(hit.score * 100)}%</span>}
          </div>
          <p className="text-[13px] font-semibold text-text-primary group-hover:text-brand transition-colors leading-snug">{title}</p>
          {hit.resum && <p className="text-[12px] text-text-secondary mt-4 line-clamp-2 leading-relaxed">{hit.resum}</p>}
          {hit.data > 0 && <p className="text-[11px] text-text-tertiary mt-6">{new Date(hit.data * 1000).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" })}</p>}
        </div>
      </div>
    </Link>
  );
}

export function CercaUniversalIA() {
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<Step>(null);
  const [stepMsg, setStepMsg] = useState("");
  const [result, setResult] = useState<IAResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSearch(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isLoading) return;
    setIsLoading(true); setResult(null); setError(null);
    setStep("understanding"); setStepMsg("Entenent la consulta...");
    try {
      const res = await fetch("/api/cerca-universal-ia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: trimmed }) });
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

  const totalDocs = result?.hits.length ?? 0;
  const intervCount = result?.hits.filter((h) => h.docType === "intervencio").length ?? 0;
  const prCount = result?.hits.filter((h) => h.docType === "proposta_resolucio").length ?? 0;
  const coneixementCount = result?.hits.filter((h) => h.docType === "coneixement").length ?? 0;
  const postSocialCount = result?.hits.filter((h) => h.docType === "post_social").length ?? 0;

  return (
    <div className="space-y-16">
      <div className="relative overflow-hidden rounded-card bg-brand px-20 py-16 shadow-card-md">
        <div className="absolute -top-10 -right-10 w-[80px] h-[80px] rounded-full bg-white/5 pointer-events-none" />
        <div className="flex items-center gap-12">
          <div className="w-[32px] h-[32px] rounded-card bg-white/15 flex items-center justify-center flex-shrink-0"><Brain size={15} className="text-white" /></div>
          <div>
            <h2 className="text-[15px] font-bold text-white leading-none">Cerca amb Intel·ligència Artificial</h2>
            <p className="text-[11px] text-white/50 mt-2">Intervencions · Propostes de Resolució · Base de Coneixement</p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSearch}>
        <div className="rounded-t-card border border-border shadow-card overflow-hidden focus-within:border-brand focus-within:shadow-card-hover transition-all">
          <textarea value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSearch(); }}
            placeholder={`Pregunta en llengua natural: "Quina és la nostra posició sobre l'habitatge?"`}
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
      </form>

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
            <span className="flex items-center gap-5 px-9 py-4 rounded-pill text-[11px] font-semibold border border-brand text-brand bg-brand-light"><Zap size={11} />{totalDocs} resultats</span>
            <div className="ml-auto flex items-center gap-8 text-[12px] text-text-tertiary">
              {intervCount > 0 && <span className="flex items-center gap-4"><Mic size={11} />{intervCount} interv.</span>}
              {prCount > 0 && <span className="flex items-center gap-4 text-violet-600"><FileText size={11} />{prCount} prop.</span>}
              {coneixementCount > 0 && <span className="flex items-center gap-4 text-amber-600"><BookOpen size={11} />{coneixementCount} coneix.</span>}
              {postSocialCount > 0 && <span className="flex items-center gap-4 text-sky-600"><Share2 size={11} />{postSocialCount} xxss</span>}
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
              {result.hits.map((hit, i) => <IAHitCard key={`${hit.docType}-${hit.id}`} hit={hit} index={i} />)}
            </div>
          ) : (
            <p className="text-[13px] text-text-tertiary py-24 text-center">Cap document relacionat</p>
          )}
        </div>
      )}
    </div>
  );
}
