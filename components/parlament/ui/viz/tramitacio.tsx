"use client";

/**
 * Tramitació d'una iniciativa: stepper de fases (registre → admissió →
 * publicació BOPC → esmenes → ponència/comissió → ple → aprovació/rebuig) amb
 * èmfasi a la fase actual i compte enrere del termini, i historial detallat
 * de tràmits amb les referències BOPC/DSPC.
 *
 * Horitzontal a partir de `md`; vertical a mòbil (mateix DOM).
 */

import { useMemo, useState } from "react";
import { Check, ChevronDown, Minus, X } from "lucide-react";
import { derivaFases, type FaseView, type TramitInput } from "./fases";
import { DeadlineChip, RefPill } from "./primitives";
import { formatData, formatDataCompacta } from "./format";
import { VizEmptyState } from "./illustrations";

const NODE: Record<FaseView["estat"], string> = {
  fet: "bg-brand text-white border-brand",
  actual: "bg-surface text-brand border-brand border-2",
  pendent: "bg-surface text-text-tertiary border-slate-300",
  omes: "bg-surface text-text-tertiary border-slate-300 border-dashed",
  fallit: "bg-red-600 text-white border-red-600",
};

/**
 * Stepper de fases. Accepta les fases ja derivades (`fases` + `actual`) o els
 * tràmits crus (`tramits` + `tipologia`), i en aquest cas les deriva.
 */
export function TramitacioStepper({
  fases: fasesIn,
  tramits,
  tipologia,
  ara,
  festius,
  aprovadaColor = "emerald",
  className = "",
}: {
  fases?: FaseView[];
  tramits?: TramitInput[];
  tipologia?: string | null;
  ara?: Date;
  festius?: string[];
  /** Color de la fase final aprovada */
  aprovadaColor?: "emerald" | "brand";
  className?: string;
}) {
  const fases = useMemo(() => fasesIn ?? derivaFases(tramits ?? [], tipologia, ara).fases, [fasesIn, tramits, tipologia, ara]);
  const n = fases.length;
  const fetes = fases.filter((f) => f.estat === "fet" || f.estat === "omes").length;
  const actual = fases.find((f) => f.estat === "actual");
  return (
    <div className={className}>
      <p className="sr-only" aria-live="polite">
        {actual ? `Fase actual: ${actual.label}. ` : ""}
        {fetes} de {n} fases completades.
      </p>
      <ol className="relative flex flex-col md:flex-row md:items-start gap-0" aria-label="Fases de la tramitació">
        {fases.map((f, i) => {
          const last = i === n - 1;
          const final = last && (f.estat === "fet" || f.estat === "fallit");
          const nodeCls = final && f.estat === "fet" && aprovadaColor === "emerald" ? "bg-emerald-600 text-white border-emerald-600" : NODE[f.estat];
          const segFet = f.estat === "fet" || f.estat === "omes";
          const isActual = f.estat === "actual";
          return (
            <li
              key={f.key}
              aria-current={isActual ? "step" : undefined}
              className={`relative flex md:flex-col md:items-center md:text-center gap-12 md:gap-8 md:flex-1 min-w-0 ${last ? "" : "pb-16 md:pb-0"}`}
            >
              {/* Connector a la fase següent */}
              {!last && (
                <span
                  aria-hidden
                  className={`absolute left-[13px] top-[30px] bottom-[2px] w-0 border-l-2 md:border-l-0 md:border-t-2 md:left-[calc(50%+18px)] md:right-[calc(-50%+18px)] md:top-[13px] md:bottom-auto md:w-auto ${
                    segFet ? "border-brand" : "border-dashed border-slate-300"
                  }`}
                />
              )}
              <span className="relative shrink-0 self-start w-[28px] h-[28px]">
                {isActual && <span aria-hidden className="absolute -inset-[5px] rounded-full bg-brand/10 animate-pulse motion-reduce:animate-none" />}
                <span className={`relative flex items-center justify-center w-[28px] h-[28px] rounded-full border text-[11px] font-bold tabular-nums transition-colors motion-reduce:transition-none ${nodeCls}`}>
                  {f.estat === "fet" ? <Check size={14} strokeWidth={3} aria-hidden /> : f.estat === "fallit" ? <X size={14} strokeWidth={3} aria-hidden /> : f.estat === "omes" ? <Minus size={12} aria-hidden /> : isActual ? <span className="w-[8px] h-[8px] rounded-full bg-brand" aria-hidden /> : i + 1}
                </span>
              </span>
              <div className="min-w-0 flex-1 md:flex-none md:w-full md:px-4 pt-[3px] md:pt-0">
                <p
                  className={`text-[12.5px] leading-tight ${
                    isActual ? "font-bold text-text-primary" : f.estat === "pendent" || f.estat === "omes" ? "font-medium text-text-tertiary" : f.estat === "fallit" ? "font-semibold text-red-700" : "font-semibold text-text-primary"
                  }`}
                >
                  {f.label}
                  <span className="sr-only">
                    {f.estat === "fet" ? " (feta)" : f.estat === "actual" ? " (en curs)" : f.estat === "omes" ? " (no aplicable)" : f.estat === "fallit" ? " (no superada)" : " (pendent)"}
                  </span>
                </p>
                {f.data && f.estat !== "pendent" && (
                  <p className="text-[11px] text-text-secondary tabular-nums mt-2 whitespace-nowrap">{formatDataCompacta(f.data, ara)}</p>
                )}
                {f.estat === "omes" && <p className="text-[11px] text-text-tertiary mt-2">No aplica</p>}
                {isActual && f.termini && (
                  <div className="mt-6 md:flex md:justify-center">
                    <DeadlineChip fi={f.termini.fi} ara={ara} festius={festius} size="xs" />
                  </div>
                )}
                {(isActual || final) && f.refs.length > 0 && (
                  <div className="flex flex-wrap md:justify-center gap-4 mt-6">
                    {f.refs.slice(-2).map((r) => (
                      <RefPill key={r} valor={r} />
                    ))}
                  </div>
                )}
                {isActual && f.detall && <p className="md:hidden text-[11.5px] text-text-secondary mt-4 leading-snug">{f.detall}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Historial de tràmits (més recent a dalt): data, descripció, òrgan i sessió,
 * publicació i termini. Es plega a partir de `limit` files.
 */
export function TramitsTimeline({
  tramits,
  tipologia,
  ara,
  festius,
  limit = 6,
  className = "",
}: {
  tramits: TramitInput[];
  tipologia?: string | null;
  ara?: Date;
  festius?: string[];
  limit?: number;
  className?: string;
}) {
  const [obert, setObert] = useState(false);
  const derivats = useMemo(() => derivaFases(tramits, tipologia, ara), [tramits, tipologia, ara]);
  const files = useMemo(() => [...derivats.tramits].reverse(), [derivats]);
  if (files.length === 0) {
    return <VizEmptyState cas="tramits" compact title="Encara no hi ha tràmits" text="Apareixeran quan el Parlament registri el primer moviment de l'expedient." />;
  }
  const visibles = obert ? files : files.slice(0, limit);
  const faseLabel = new Map(derivats.fases.map((f) => [f.key, f.label]));
  return (
    <div className={className}>
      <ol className="relative" aria-label="Historial de tràmits">
        <span aria-hidden className="absolute left-[5px] top-[8px] bottom-[8px] w-px bg-border" />
        {visibles.map((t, i) => {
          const obertTermini = t.terminiFi && new Date(t.terminiFi) >= new Date((ara ?? new Date()).toDateString());
          return (
            <li key={`${t.iso}-${t.descripcio}-${i}`} className="relative grid grid-cols-[12px_1fr] gap-x-12 py-7">
              <span aria-hidden className={`relative mt-[5px] w-[11px] h-[11px] rounded-full border-2 ${i === 0 ? "bg-brand border-brand" : "bg-surface border-slate-300"}`} />
              <div className="min-w-0 flex flex-col sm:flex-row sm:items-start gap-x-12 gap-y-4">
                <div className="min-w-0 flex-1">
                  <p className={`text-[13px] leading-snug ${i === 0 ? "font-semibold text-text-primary" : "text-text-primary"}`}>{t.descripcio}</p>
                  <p className="text-[11px] text-text-secondary mt-2 flex flex-wrap items-center gap-x-6 gap-y-2">
                    <time dateTime={t.iso} className="tabular-nums font-medium">{formatData(t.iso, { any: true })}</time>
                    {t.fase && <span className="text-text-tertiary">· {faseLabel.get(t.fase)}</span>}
                    {t.organ && <span>· {t.organ}{t.sessio ? `, sessió ${t.sessio}` : ""}</span>}
                  </p>
                  {t.observacions && <p className="text-[11px] text-text-tertiary mt-2">{t.observacions}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-4 sm:justify-end shrink-0">
                  {t.terminiFi && obertTermini && <DeadlineChip fi={t.terminiFi} ara={ara} festius={festius} size="xs" />}
                  {t.publicacio && <RefPill valor={t.publicacio} href={t.href} />}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {files.length > limit && (
        <button
          type="button"
          onClick={() => setObert((o) => !o)}
          aria-expanded={obert}
          className="mt-4 ml-24 inline-flex items-center gap-4 h-[32px] px-10 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light transition-colors"
        >
          <ChevronDown size={13} aria-hidden className={`transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} />
          {obert ? "Mostra'n menys" : `Mostra els ${files.length} tràmits`}
        </button>
      )}
    </div>
  );
}
