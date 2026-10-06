"use client";

/**
 * Pestanya «Ordre del dia»: punts amb minut d'inici, durada, resultat i qui hi
 * intervé. Clic → salta al debat i el ressalta; el punt en curs es marca.
 */

import { memo } from "react";
import { Clock, Play } from "lucide-react";
import { StatusBadge } from "../ui";
import { resultatPunt, TipologiaBadge, VizEmptyState } from "../ui/viz";
import { etiquetaTemps, formatDur, type PuntResolt } from "./logica";
import { AvatarPila } from "./Orador";
import type { VisorFont, VisorOrador } from "./tipus";

export function PanellOrdre({
  punts,
  fonts,
  actual,
  destacat,
  reproduint,
  oradorsPerPunt,
  rellotge,
  onSalta,
}: {
  punts: PuntResolt[];
  fonts: Map<string, VisorFont>;
  actual: string | null;
  destacat: string | null;
  reproduint: boolean;
  oradorsPerPunt: Map<string, VisorOrador[]>;
  rellotge: boolean;
  onSalta: (p: PuntResolt) => void;
}) {
  if (punts.length === 0) {
    return <VizEmptyState cas="sessio" compact bordered={false} title="Ordre del dia no disponible" text="Es publica a l'agenda uns dies abans de la sessió." />;
  }
  return (
    <ol className="divide-y divide-border" aria-label="Punts de l'ordre del dia">
      {punts.map((p) => (
        <PuntItem
          key={String(p.ordre)}
          p={p}
          font={p.fontIdR ? fonts.get(p.fontIdR) : undefined}
          actiu={actual === String(p.ordre)}
          destacat={destacat === String(p.ordre)}
          reproduint={reproduint}
          oradors={oradorsPerPunt.get(String(p.ordre)) ?? []}
          rellotge={rellotge}
          onSalta={onSalta}
        />
      ))}
    </ol>
  );
}

const PuntItem = memo(function PuntItem({
  p,
  font,
  actiu,
  destacat,
  reproduint,
  oradors,
  rellotge,
  onSalta,
}: {
  p: PuntResolt;
  font: VisorFont | undefined;
  actiu: boolean;
  destacat: boolean;
  reproduint: boolean;
  oradors: VisorOrador[];
  rellotge: boolean;
  onSalta: (p: PuntResolt) => void;
}) {
  const r = p.resultat ? resultatPunt(p.resultat) : null;
  const teTemps = p.iniciR !== null;
  const durada = teTemps && p.fiR !== null ? (p.fiR as number) - (p.iniciR as number) : null;
  const hora = teTemps ? etiquetaTemps(font, p.iniciR as number, rellotge) : null;
  return (
    <li
      id={`visor-punt-${p.ordre}`}
      aria-current={actiu ? "step" : undefined}
      className={`relative scroll-mt-[340px] lg:scroll-mt-[12px] transition-colors motion-reduce:transition-none ${
        destacat ? "bg-amber-50 ring-2 ring-inset ring-amber-300" : actiu ? "bg-brand-light/60" : p.propi ? "bg-amber-50/40" : ""
      }`}
    >
      {actiu && <span aria-hidden className="absolute left-0 top-0 bottom-0 w-[3px] bg-brand" />}
      {!actiu && p.propi && <span aria-hidden className="absolute left-0 top-10 bottom-10 w-[3px] rounded-r-full bg-amber-400" />}
      <button
        type="button"
        disabled={!teTemps}
        onClick={() => onSalta(p)}
        className="w-full text-left grid grid-cols-[28px_1fr] gap-x-10 px-14 sm:px-16 py-12 hover:bg-background/70 disabled:hover:bg-transparent disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/50"
        aria-label={`Punt ${p.ordre}: ${p.titol}${hora ? `. Anar al debat (${hora})` : ". Sense marca de temps"}`}
      >
        <span
          className={`mt-[1px] w-[28px] h-[28px] rounded-full inline-flex items-center justify-center text-[12px] font-bold tabular-nums ${
            actiu ? "bg-brand text-white" : p.propi ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300" : "bg-slate-100 text-text-secondary"
          }`}
          aria-hidden
        >
          {p.ordre}
        </span>
        <span className="min-w-0 block">
          <span className="block text-[13px] font-semibold text-text-primary leading-snug line-clamp-3">{p.titol}</span>
          <span className="flex flex-wrap items-center gap-x-8 gap-y-6 mt-8">
            {hora ? (
              <span className={`inline-flex items-center gap-4 h-[22px] px-7 rounded-pill text-[11px] font-semibold tabular-nums ${actiu ? "bg-brand text-white" : "bg-text-primary text-white"}`}>
                <Play size={9} className="fill-current" aria-hidden />
                {hora}
              </span>
            ) : (
              <span className="text-[11px] text-text-tertiary">Sense marca de temps</span>
            )}
            {durada !== null && durada > 0 && (
              <span className="inline-flex items-center gap-3 text-[11px] text-text-secondary tabular-nums">
                <Clock size={11} className="text-text-tertiary" aria-hidden />
                {formatDur(durada)}
              </span>
            )}
            {r && (
              <StatusBadge tone={r.tone} dot size="xs">
                {r.label}
              </StatusBadge>
            )}
            {p.vots && (
              <span className="text-[11px] tabular-nums text-text-secondary">
                <span className="text-emerald-700 font-semibold">{p.vots.favor}</span>
                {" · "}
                <span className="text-red-700 font-semibold">{p.vots.contra}</span>
                {" · "}
                <span>{p.vots.abstencio}</span>
              </span>
            )}
            {actiu && reproduint && (
              <span className="inline-flex items-center gap-4 text-[10px] font-bold uppercase tracking-[1px] text-brand">
                <span className="w-[6px] h-[6px] rounded-full bg-brand motion-safe:animate-pulse" aria-hidden />
                Ara
              </span>
            )}
          </span>
          {(p.tipologia || p.numExpedient || oradors.length > 0) && (
            <span className="flex flex-wrap items-center gap-x-8 gap-y-6 mt-8">
              {(p.tipologia || p.numExpedient) && <TipologiaBadge valor={p.tipologia ?? p.numExpedient} compact />}
              {p.propi && <span className="text-[10px] font-bold uppercase tracking-[0.8px] text-amber-800">Iniciativa pròpia</span>}
              {oradors.length > 0 && (
                <span className="ml-auto">
                  <AvatarPila oradors={oradors} />
                </span>
              )}
            </span>
          )}
        </span>
      </button>
    </li>
  );
});
