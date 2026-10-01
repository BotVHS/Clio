"use client";

/**
 * Targeta «Canvis al consistori»: relleus, baixes i canvis de grup en ordre
 * cronològic (el més recent primer). Cada canvi permet veure la composició
 * just abans i just després.
 */

import { useState } from "react";
import { ArrowLeftRight, ArrowRight, ChevronDown, LogOut, Shuffle } from "lucide-react";
import type { Regidor } from "@/lib/municipi-grups";
import type { GrupsIndex } from "../useGrups";
import { diaAnterior, formatDia, type CanviConsistori } from "./model";
import { ClauChip } from "./ui";

const VISIBLES = 5;

export function CanvisConsistori({
  canvis,
  index,
  diaActiu,
  onVeure,
  onObre,
  buit,
}: {
  canvis: CanviConsistori[];
  index: GrupsIndex;
  /** Dia que es mostra ara (per marcar els botons actius) */
  diaActiu: string;
  onVeure: (dia: string) => void;
  onObre: (r: Regidor) => void;
  /** Text de l'estat buit (només editors); sense, la targeta s'amaga si no hi ha canvis */
  buit?: string;
}) {
  const [totes, setTotes] = useState(false);
  if (canvis.length === 0 && !buit) return null;
  const visibles = totes ? canvis : canvis.slice(0, VISIBLES);

  return (
    <section aria-labelledby="canvis-titol" className="bg-surface border border-border rounded-card shadow-card">
      <header className="flex items-baseline gap-8 px-14 sm:px-18 pt-14 pb-10">
        <h3 id="canvis-titol" className="flex-1 text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
          Canvis al consistori {canvis.length > 0 && <span className="tabular-nums text-text-tertiary">· {canvis.length}</span>}
        </h3>
      </header>

      {canvis.length === 0 ? (
        <p className="px-14 sm:px-18 pb-14 text-[12px] text-text-secondary leading-relaxed">{buit}</p>
      ) : (
        <>
          <ol className="border-t border-border divide-y divide-border/70">
            {visibles.map((c) => (
              <li key={c.key} className="flex flex-col sm:flex-row sm:items-center gap-x-12 gap-y-6 px-14 sm:px-18 py-10">
                <div className="flex items-start gap-10 flex-1 min-w-0">
                  <IconaCanvi c={c} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-text-tertiary tabular-nums">
                      <time dateTime={c.dia}>{formatDia(c.dia, true)}</time>
                    </p>
                    <DescripcioCanvi c={c} index={index} onObre={onObre} />
                  </div>
                </div>
                <div className="flex gap-4 pl-[34px] sm:pl-0 shrink-0" role="group" aria-label={`Composició al voltant del ${formatDia(c.dia)}`}>
                  <BotoDia actiu={diaActiu === diaAnterior(c.dia)} onClick={() => onVeure(diaAnterior(c.dia))} label={`Composició el dia abans (${formatDia(diaAnterior(c.dia))})`}>
                    Abans
                  </BotoDia>
                  <BotoDia actiu={diaActiu === c.dia} onClick={() => onVeure(c.dia)} label={`Composició el ${formatDia(c.dia)}`}>
                    Després
                  </BotoDia>
                </div>
              </li>
            ))}
          </ol>
          {canvis.length > VISIBLES && (
            <button
              type="button"
              onClick={() => setTotes((t) => !t)}
              aria-expanded={totes}
              className="w-full flex items-center justify-center gap-6 min-h-[40px] border-t border-border text-[12px] font-semibold text-brand hover:bg-background rounded-b-card"
            >
              {totes ? "Mostra'n menys" : `Mostra'ls tots (${canvis.length})`}
              <ChevronDown size={13} aria-hidden className={`transition-transform motion-reduce:transition-none ${totes ? "rotate-180" : ""}`} />
            </button>
          )}
        </>
      )}
    </section>
  );
}

function BotoDia({ actiu, onClick, label, children }: { actiu: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={actiu}
      title={label}
      className={`h-[32px] px-10 rounded-small border text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        actiu ? "bg-brand-light text-brand border-brand/30" : "bg-surface text-text-secondary border-border hover:text-text-primary hover:border-slate-300"
      }`}
    >
      {children}
    </button>
  );
}

function IconaCanvi({ c }: { c: CanviConsistori }) {
  const [Icona, cls] =
    c.tipus === "relleu" ? [ArrowLeftRight, "bg-sky-50 text-sky-700"] : c.tipus === "baixa" ? [LogOut, "bg-slate-100 text-slate-700"] : [Shuffle, "bg-amber-50 text-amber-800"];
  return (
    <span className={`w-[24px] h-[24px] rounded-full flex items-center justify-center shrink-0 mt-[1px] ${cls}`} aria-hidden>
      <Icona size={12} />
    </span>
  );
}

function Nom({ r, onObre }: { r: Regidor; onObre: (r: Regidor) => void }) {
  return (
    <button type="button" onClick={() => onObre(r)} className="font-semibold text-text-primary hover:text-brand hover:underline underline-offset-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[3px]" title={`Historial de ${r.nom}`}>
      {r.nom}
    </button>
  );
}

function DescripcioCanvi({ c, index, onObre }: { c: CanviConsistori; index: GrupsIndex; onObre: (r: Regidor) => void }) {
  if (c.tipus === "relleu")
    return (
      <p className="text-[13px] text-text-secondary leading-snug">
        <span className="sr-only">Relleu: </span>
        {c.sortint ? <Nom r={c.sortint} onObre={onObre} /> : "Un regidor"} deixa l&apos;acta
        {c.motiu ? <span className="text-text-tertiary"> ({c.motiu.toLowerCase()})</span> : null}; l&apos;agafa <Nom r={c.entrant} onObre={onObre} />.
      </p>
    );
  if (c.tipus === "baixa")
    return (
      <p className="text-[13px] text-text-secondary leading-snug">
        <Nom r={c.sortint} onObre={onObre} /> deixa l&apos;acta{c.motiu ? <span className="text-text-tertiary"> ({c.motiu.toLowerCase()})</span> : null}.
      </p>
    );
  return (
    <div className="text-[13px] text-text-secondary leading-snug">
      <p className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Nom r={c.regidor} onObre={onObre} />
        <span className="inline-flex items-center gap-6">
          <ClauChip clau={c.de} index={index} />
          <ArrowRight size={12} aria-hidden className="text-text-tertiary" />
          <span className="sr-only">passa a</span>
          <ClauChip clau={c.a} index={index} className="text-text-primary" />
        </span>
      </p>
      {c.notes && <p className="text-[12px] text-text-tertiary mt-2 break-words">{c.notes}</p>}
    </div>
  );
}
