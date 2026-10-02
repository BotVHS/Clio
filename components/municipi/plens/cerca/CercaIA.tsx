"use client";

/**
 * Resultats de la Cerca IA: progrés per passos mentre es processa, què ha
 * entès de la consulta, els fragments a mesura que arriben i la resposta amb
 * cites numerades [n] que porten al fragment (i d'allà, al segon del vídeo).
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Loader2, RotateCcw, Sparkles, Target } from "lucide-react";
import { ActionButton } from "@/components/municipi/tauler/ui";
import type { CercaHit } from "@/lib/municipi-plens-cerca";
import { termesConsulta } from "@/lib/municipi-plens-cerca";
import { formatTemps } from "@/lib/municipi-plens";
import { BarraProgres } from "../ui";
import type { GrupsIndex } from "../useGrups";
import { HitCard, HitSkeleton, contextPle } from "./HitCard";
import { PASSOS_IA, type EstatCercaIA } from "./useCercaIA";

export function CercaIAResultats({
  ia,
  grups,
  onReintenta,
  onNova,
}: {
  ia: EstatCercaIA;
  grups: GrupsIndex | null;
  onReintenta: () => void;
  onNova: () => void;
}) {
  const [destacat, setDestacat] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLAnchorElement>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const numeros = useMemo(() => new Map(ia.hits.map((h, i) => [h.id, i + 1])), [ia.hits]);
  const termes = useMemo(
    () => termesConsulta([ia.consulta, ia.entesa?.searchQuery ?? "", ...(ia.entesa?.topics ?? [])].join(" ")),
    [ia.consulta, ia.entesa]
  );

  const veesCita = useCallback((id: string) => {
    const el = refs.current.get(id);
    if (!el) return;
    const redueix = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: redueix ? "auto" : "smooth", block: "center" });
    el.focus({ preventScroll: true });
    setDestacat(id);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDestacat(null), 2600);
  }, []);

  const cercant = ia.estat === "cercant";

  return (
    <div className="space-y-14">
      {cercant && <ProgresIA ia={ia} />}

      {ia.entesa && (ia.entesa.intent || ia.entesa.topics.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-8 gap-y-6 px-2 text-[12px] text-text-secondary">
          <Target size={13} className="text-text-tertiary shrink-0" aria-hidden />
          {ia.entesa.intent && <span className="min-w-0">{ia.entesa.intent}</span>}
          {ia.entesa.topics.map((t) => (
            <span key={t} className="text-[11px] font-medium px-8 py-[2px] rounded-pill border border-border bg-surface text-text-secondary">
              {t}
            </span>
          ))}
        </div>
      )}

      {ia.estat === "error" && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-start gap-12 rounded-card border border-red-200 bg-red-50 p-14">
          <AlertTriangle size={18} className="text-red-600 shrink-0 mt-[1px]" aria-hidden />
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-semibold text-red-800">No s&apos;ha pogut completar la cerca IA</p>
            <p className="text-[12px] text-red-700 mt-2 break-words">{ia.error}</p>
          </div>
          <div className="flex gap-6 shrink-0">
            <ActionButton size="sm" variant="secondary" onClick={onReintenta}>
              <RotateCcw size={12} aria-hidden /> Torna-ho a provar
            </ActionButton>
            <ActionButton size="sm" variant="ghost" onClick={onNova}>
              Nova cerca
            </ActionButton>
          </div>
        </div>
      )}

      {ia.estat === "fet" && ia.resposta != null && (
        <section aria-labelledby="cerca-ia-resposta" className="rounded-card border border-brand/20 bg-surface shadow-card overflow-hidden">
          <div className="flex flex-wrap items-center gap-8 px-16 py-10 bg-brand-light border-b border-brand/15">
            <Sparkles size={13} className="text-brand" aria-hidden />
            <h3 id="cerca-ia-resposta" className="text-[11px] font-bold uppercase tracking-[1.5px] text-brand">
              Resposta
            </h3>
            {ia.iniciatAt && ia.acabatAt && (
              <span className="text-[11px] text-brand/70 tabular-nums">· {Math.max(1, Math.round((ia.acabatAt - ia.iniciatAt) / 1000))} s</span>
            )}
            <ActionButton size="sm" variant="ghost" onClick={onNova} className="ml-auto -my-4 text-brand hover:text-brand-hover hover:bg-white/60">
              <RotateCcw size={12} aria-hidden /> Nova cerca
            </ActionButton>
          </div>
          <div className="px-16 py-14">
            {ia.resposta.trim() ? (
              <RespostaIA text={ia.resposta} hits={ia.hits} numeros={numeros} onCita={veesCita} />
            ) : (
              <p className="text-[13px] text-text-secondary">La IA no ha redactat cap resposta. Revisa els fragments trobats a sota.</p>
            )}
          </div>
        </section>
      )}

      {(ia.hits.length > 0 || cercant) && (
        <section aria-labelledby="cerca-ia-fonts" className="space-y-8">
          <h3 id="cerca-ia-fonts" className="flex items-baseline gap-8 px-2 text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
            Fonts
            {ia.hits.length > 0 && (
              <span className="text-[11px] font-medium normal-case tracking-normal text-text-tertiary tabular-nums">
                {ia.hits.length} {ia.hits.length === 1 ? "fragment" : "fragments"}
              </span>
            )}
          </h3>
          {ia.hits.length > 0 ? (
            <ol className="space-y-8 pl-10">
              {ia.hits.map((h) => (
                <li key={`${h.tipus}-${h.id}`}>
                  <HitCard
                    ref={(el) => {
                      if (el) refs.current.set(h.id, el);
                      else refs.current.delete(h.id);
                    }}
                    hit={h}
                    termes={termes}
                    grups={grups}
                    numero={numeros.get(h.id)}
                    destacat={destacat === h.id}
                  />
                </li>
              ))}
            </ol>
          ) : (
            <div className="space-y-8" aria-busy="true" aria-label="Cercant fragments">
              <HitSkeleton />
              <HitSkeleton />
            </div>
          )}
        </section>
      )}

      {ia.estat === "fet" && ia.hits.length === 0 && (
        <p className="text-[13px] text-text-tertiary text-center py-16">No s&apos;ha trobat cap fragment relacionat amb la consulta.</p>
      )}
    </div>
  );
}

// ─── Progrés ─────────────────────────────────────────────────────────────────

function ProgresIA({ ia }: { ia: EstatCercaIA }) {
  const [ara, setAra] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAra(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const idx = Math.max(0, PASSOS_IA.findIndex((p) => p.id === ia.pas));
  // Cada pas compta un terç; el pas en curs, mig terç
  const pct = ((idx + 0.5) / PASSOS_IA.length) * 100;
  const segons = ia.iniciatAt ? Math.max(0, Math.round((ara - ia.iniciatAt) / 1000)) : 0;

  return (
    <div className="rounded-card border border-border bg-surface shadow-card overflow-hidden">
      <div className="flex items-center gap-10 px-16 py-10 bg-brand-light border-b border-brand/15">
        <Loader2 size={14} className="text-brand animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
        <p className="flex-1 min-w-0 text-[13px] font-semibold text-brand truncate">{ia.pasMsg || PASSOS_IA[idx].label}</p>
        <span className="text-[11px] text-brand/70 tabular-nums shrink-0">
          {Math.round(pct)}% · {segons} s
        </span>
      </div>
      <div className="px-16 pt-12 pb-14 space-y-10">
        <BarraProgres value={pct} label="Progrés de la cerca IA" barCls="bg-brand" height={4} />
        <ol className="flex flex-wrap items-center gap-y-6">
          {PASSOS_IA.map((p, i) => {
            const fet = i < idx;
            const actiu = i === idx;
            return (
              <li key={p.id} className="flex items-center">
                <span
                  aria-current={actiu ? "step" : undefined}
                  className={`inline-flex items-center gap-4 px-8 py-4 rounded-pill text-[11px] font-semibold border transition-colors ${
                    fet
                      ? "border-emerald-200 text-emerald-700 bg-emerald-50"
                      : actiu
                        ? "border-brand/40 text-brand bg-brand-light"
                        : "border-border text-text-tertiary bg-background"
                  }`}
                >
                  {fet ? (
                    <Check size={10} aria-hidden />
                  ) : actiu ? (
                    <Loader2 size={10} className="animate-spin motion-reduce:animate-none" aria-hidden />
                  ) : (
                    <span className="w-[7px] h-[7px] rounded-full border border-current opacity-50" aria-hidden />
                  )}
                  {p.label}
                  {fet && <span className="sr-only"> (fet)</span>}
                </span>
                {i < PASSOS_IA.length - 1 && <span className={`w-[14px] h-[1px] mx-2 shrink-0 ${fet ? "bg-emerald-300" : "bg-border"}`} aria-hidden />}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

// ─── Resposta amb cites ──────────────────────────────────────────────────────

/** **negreta**, *cursiva* i `codi` dins d'una línia. */
function markdownLinia(text: string, key: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g).map((p, i) => {
    const k = `${key}-${i}`;
    if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={k} className="font-semibold text-text-primary">{p.slice(2, -2)}</strong>;
    if (/^\*[^*\n]+\*$/.test(p)) return <em key={k}>{p.slice(1, -1)}</em>;
    if (/^`[^`\n]+`$/.test(p)) return <code key={k} className="px-4 bg-background border border-border rounded-[4px] text-[12px] font-mono">{p.slice(1, -1)}</code>;
    return <Fragment key={k}>{p}</Fragment>;
  });
}

const REF_RE = /(\[REF:[^\]]+\])/g;

/** Ids d'una cita: admet [REF:a], [REF:a, b] i [REF:a, REF:b]. */
function idsDeCita(part: string): string[] | null {
  const m = part.match(/^\[REF:([^\]]+)\]$/);
  if (!m) return null;
  return m[1]
    .split(/[,;]\s*/)
    .map((s) => s.replace(/^REF:/, "").trim())
    .filter(Boolean);
}

function RespostaIA({
  text,
  hits,
  numeros,
  onCita,
}: {
  text: string;
  hits: CercaHit[];
  numeros: Map<string, number>;
  onCita: (id: string) => void;
}) {
  const perId = useMemo(() => new Map(hits.map((h) => [h.id, h])), [hits]);

  function cites(ids: string[], key: string) {
    return ids.map((id, j) => {
      const n = numeros.get(id);
      const h = perId.get(id);
      if (!n || !h) return null;
      const qui = h.regidor?.nom || h.parlant || h.titol;
      const quan = [contextPle(h), h.inici != null ? formatTemps(h.inici) : null].filter(Boolean).join(" · ");
      const desc = [qui, quan].filter(Boolean).join(" — ");
      return (
        <button
          key={`${key}-${j}`}
          type="button"
          onClick={() => onCita(id)}
          title={desc}
          aria-label={`Font ${n}: ${desc}`}
          className="inline-flex items-center justify-center align-[2px] min-w-[20px] h-[18px] px-4 mx-[2px] rounded-[5px] border border-brand/30 bg-brand-light text-brand text-[10px] font-bold tabular-nums leading-none hover:bg-brand hover:text-white hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 transition-colors before:content-[''] before:absolute before:-inset-[7px] relative"
        >
          {n}
        </button>
      );
    });
  }

  // Blocs per línia: paràgrafs, vinyetes, llistes numerades i títols
  const linies = text.replace(/\r\n/g, "\n").split("\n");
  const blocs: React.ReactNode[] = [];
  linies.forEach((linia, i) => {
    const t = linia.trim();
    if (!t) return;
    const contingut = (s: string) =>
      s.split(REF_RE).map((part, k) => {
        const ids = idsDeCita(part);
        return ids ? <Fragment key={k}>{cites(ids, `${i}-${k}`)}</Fragment> : <Fragment key={k}>{markdownLinia(part, `${i}-${k}`)}</Fragment>;
      });
    const titol = t.match(/^#{1,4}\s+(.*)$/);
    const vinyeta = t.match(/^[•·\-*]\s+(.*)$/);
    const numerada = t.match(/^(\d+)[.)]\s+(.*)$/);
    if (titol) {
      blocs.push(<p key={i} className="text-[13px] font-semibold text-text-primary pt-4">{contingut(titol[1])}</p>);
    } else if (vinyeta) {
      blocs.push(
        <p key={i} className="flex gap-8">
          <span className="text-brand shrink-0" aria-hidden>•</span>
          <span className="flex-1 min-w-0">{contingut(vinyeta[1])}</span>
        </p>
      );
    } else if (numerada) {
      blocs.push(
        <p key={i} className="flex gap-8">
          <span className="text-brand font-semibold tabular-nums shrink-0">{numerada[1]}.</span>
          <span className="flex-1 min-w-0">{contingut(numerada[2])}</span>
        </p>
      );
    } else {
      blocs.push(<p key={i}>{contingut(t)}</p>);
    }
  });

  return <div className="text-[14px] leading-relaxed text-text-primary space-y-8 break-words">{blocs}</div>;
}
