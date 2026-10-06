"use client";

/**
 * Pestanya «Intervencions»: temps de paraula per grup i llista per orador
 * (temps total, nombre d'intervencions i cada moment, clicable).
 */

import { memo, useMemo } from "react";
import { SectionLabel } from "../ui";
import { SpeakingTimeByGroup, VizEmptyState } from "../ui/viz";
import { aIntervencions, colorOrador, etiquetaTemps, formatDur, resumPerOrador, type ResumOrador } from "./logica";
import { OradorAvatar, OradorGrup } from "./Orador";
import type { VisorFont, VisorOrador, VisorSegment } from "./tipus";

export function PanellIntervencions({
  segments,
  oradors,
  fonts,
  actiuId,
  rellotge,
  filtres,
  buitAccio,
  onSalta,
}: {
  segments: VisorSegment[];
  oradors: Map<string, VisorOrador>;
  fonts: Map<string, VisorFont>;
  actiuId: string | null;
  rellotge: boolean;
  filtres: React.ReactNode;
  buitAccio?: React.ReactNode;
  onSalta: (s: VisorSegment) => void;
}) {
  const resum = useMemo(() => resumPerOrador(segments, oradors), [segments, oradors]);
  const vistes = useMemo(() => aIntervencions(segments, oradors), [segments, oradors]);
  const max = resum[0]?.total ?? 1;
  return (
    <div>
      <div className="lg:sticky lg:top-0 z-[5] bg-surface/95 backdrop-blur-[2px] border-b border-border px-14 sm:px-16 py-10">{filtres}</div>
      {resum.length === 0 ? (
        <VizEmptyState cas="video" compact bordered={false} title="Cap intervenció amb aquests filtres" action={buitAccio} />
      ) : (
        <>
          <div className="px-14 sm:px-16 pt-14 pb-12 border-b border-border">
            <SectionLabel>Temps de paraula per grup</SectionLabel>
            <SpeakingTimeByGroup intervencions={vistes} className="mt-8" />
          </div>
          <div className="px-14 sm:px-16 pt-12">
            <SectionLabel>
              Per orador <span className="normal-case tracking-normal font-medium text-text-tertiary">· {resum.length}</span>
            </SectionLabel>
          </div>
          <ul className="divide-y divide-border" aria-label="Intervencions per orador">
            {resum.map((r) => (
              <OradorFila key={r.orador.clau} r={r} max={max} fonts={fonts} actiuId={actiuId} rellotge={rellotge} onSalta={onSalta} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const OradorFila = memo(function OradorFila({
  r,
  max,
  fonts,
  actiuId,
  rellotge,
  onSalta,
}: {
  r: ResumOrador;
  max: number;
  fonts: Map<string, VisorFont>;
  actiuId: string | null;
  rellotge: boolean;
  onSalta: (s: VisorSegment) => void;
}) {
  const parla = r.segments.some((s) => s.id === actiuId);
  const color = colorOrador(r.orador);
  return (
    <li className={`relative px-14 sm:px-16 py-12 ${parla ? "bg-brand-light/60" : r.orador.propi ? "bg-amber-50/40" : ""}`}>
      {parla && <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-brand" aria-hidden />}
      <div className="flex items-center gap-10">
        <OradorAvatar orador={r.orador} size={36} />
        <div className="flex-1 min-w-0">
          <p className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="text-[13px] font-semibold text-text-primary">{r.orador.nom}</span>
            <OradorGrup orador={r.orador} />
            {parla && <span className="text-[10px] font-bold uppercase tracking-[1px] text-brand">Parla ara</span>}
          </p>
          {r.orador.carrec && <p className="text-[11.5px] text-text-secondary truncate mt-2">{r.orador.carrec}</p>}
        </div>
        <span className="text-right shrink-0">
          <span className="block text-[13px] font-semibold text-text-primary tabular-nums">{formatDur(r.total)}</span>
          <span className="block text-[11px] text-text-tertiary tabular-nums">
            {r.segments.length} {r.segments.length === 1 ? "intervenció" : "intervencions"}
          </span>
        </span>
      </div>
      <div className="mt-8 ml-[46px] h-[4px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
        <div className="h-full rounded-full" style={{ width: `${Math.max(2, (r.total / max) * 100)}%`, background: color }} />
      </div>
      <div className="mt-8 ml-[46px] flex flex-wrap gap-4" role="group" aria-label={`Intervencions de ${r.orador.nom}`}>
        {r.segments.map((s) => {
          const on = s.id === actiuId;
          const hora = etiquetaTemps(fonts.get(s.fontId), s.inici, rellotge);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onSalta(s)}
              aria-label={`Reprodueix des de ${hora}${s.actuacio ? ` (${s.actuacio})` : ""}, ${formatDur(s.fi - s.inici)}`}
              title={s.actuacio ?? undefined}
              className={`inline-flex items-center gap-4 h-[28px] px-8 rounded-pill border text-[11.5px] font-semibold tabular-nums transition-colors ${
                on ? "bg-brand border-brand text-white" : "bg-surface border-border text-text-secondary hover:text-brand hover:border-brand/40"
              }`}
            >
              {hora}
              <span className={`font-medium ${on ? "text-white/80" : "text-text-tertiary"}`}>{formatDur(s.fi - s.inici)}</span>
            </button>
          );
        })}
      </div>
    </li>
  );
});
