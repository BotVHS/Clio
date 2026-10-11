"use client";

/**
 * Pestanya «Intervencions»: temps de paraula per grup i dues vistes:
 * - «Què s'ha dit» (per defecte si hi ha transcripció): cada intervenció amb
 *   qui parla i el text (retallat a 3 línies, «Llegir més», copiar i panell
 *   lateral amb el text complet).
 * - «Per orador»: temps total, nombre d'intervencions i cada moment, clicable.
 */

import { memo, useMemo, useState } from "react";
import { AlignLeft, Play, Users } from "lucide-react";
import { SectionLabel, SegmentedControl } from "../ui";
import { SpeakingTimeByGroup, VizEmptyState } from "../ui/viz";
import { BotoCopia, BotoTextComplet, ContingutDrawer, CosRetallat, TextDestacat } from "../ui/contingut";
import { aIntervencions, colorOrador, etiquetaTemps, formatDur, resumPerOrador, type ResumOrador } from "./logica";
import { OradorAvatar, OradorGrup } from "./Orador";
import type { VisorFont, VisorOrador, VisorSegment } from "./tipus";

type Vista = "contingut" | "oradors";
export type InfoPunt = (clau: string) => { label: string; nom: string; titol: string } | null;

export function PanellIntervencions({
  segments,
  oradors,
  fonts,
  actiuId,
  rellotge,
  filtres,
  buitAccio,
  onSalta,
  infoPunt,
  font,
  onMenu,
}: {
  segments: VisorSegment[];
  oradors: Map<string, VisorOrador>;
  fonts: Map<string, VisorFont>;
  actiuId: string | null;
  rellotge: boolean;
  filtres: React.ReactNode;
  buitAccio?: React.ReactNode;
  onSalta: (s: VisorSegment) => void;
  /** Punt de l'ordre del dia d'una intervenció (context a cada targeta) */
  infoPunt?: InfoPunt;
  /** Document d'on surt la transcripció (DSPC o transcripció provisional) */
  font?: { label: string; href?: string | null } | null;
  /** Menú contextual (clic dret) d'una intervenció: accions d'Altaveu */
  onMenu?: (s: VisorSegment, e: React.MouseEvent) => void;
}) {
  const resum = useMemo(() => resumPerOrador(segments, oradors), [segments, oradors]);
  const vistes = useMemo(() => aIntervencions(segments, oradors), [segments, oradors]);
  const max = resum[0]?.total ?? 1;
  const ambText = useMemo(() => segments.some((s) => !!s.text?.trim()), [segments]);
  const [vista, setVista] = useState<Vista>(ambText ? "contingut" : "oradors");
  const [obert, setObert] = useState<VisorSegment | null>(null);
  return (
    <div>
      <div className="bg-surface border-b border-border px-12 sm:px-16 py-10">{filtres}</div>
      {resum.length === 0 ? (
        <VizEmptyState cas="video" compact bordered={false} title="Cap intervenció amb aquests filtres" action={buitAccio} />
      ) : (
        <>
          <div className="px-14 sm:px-16 pt-14 pb-12 border-b border-border">
            <SectionLabel>Temps de paraula per grup</SectionLabel>
            <SpeakingTimeByGroup intervencions={vistes} className="mt-8" />
          </div>
          <div className="px-14 sm:px-16 pt-12 flex flex-wrap items-center justify-between gap-8">
            <SectionLabel>
              {vista === "contingut" ? "Què s'ha dit" : "Per orador"}{" "}
              <span className="normal-case tracking-normal font-medium text-text-tertiary">· {vista === "contingut" ? segments.length : resum.length}</span>
            </SectionLabel>
            <SegmentedControl<Vista>
              size="sm"
              label="Vista de les intervencions"
              value={vista}
              onChange={setVista}
              options={[
                { value: "contingut", label: "Què s'ha dit", icon: <AlignLeft size={12} aria-hidden /> },
                { value: "oradors", label: "Per orador", icon: <Users size={12} aria-hidden /> },
              ]}
            />
          </div>
          {vista === "contingut" ? (
            <ol className="mt-8 divide-y divide-border border-t border-border" aria-label="Intervencions amb el text">
              {segments.map((s) => (
                <IntervencioTarja
                  key={s.id}
                  s={s}
                  orador={oradors.get(s.oradorClau)}
                  font={fonts.get(s.fontId)}
                  actiu={s.id === actiuId}
                  rellotge={rellotge}
                  punt={s.punt && infoPunt ? infoPunt(s.punt) : null}
                  onSalta={onSalta}
                  onObre={setObert}
                  onMenu={onMenu}
                />
              ))}
            </ol>
          ) : (
            <ul className="divide-y divide-border" aria-label="Intervencions per orador">
              {resum.map((r) => (
                <OradorFila key={r.orador.clau} r={r} max={max} fonts={fonts} actiuId={actiuId} rellotge={rellotge} onSalta={onSalta} />
              ))}
            </ul>
          )}
        </>
      )}
      <IntervencioDrawer
        s={obert}
        orador={obert ? oradors.get(obert.oradorClau) : undefined}
        hora={obert ? etiquetaTemps(fonts.get(obert.fontId), obert.inici, rellotge) : ""}
        punt={obert?.punt && infoPunt ? infoPunt(obert.punt) : null}
        font={font}
        onClose={() => setObert(null)}
        onSalta={(s) => {
          setObert(null);
          onSalta(s);
        }}
      />
    </div>
  );
}

/** Paràgrafs de la transcripció (separats per salts de línia). */
function TextIntervencio({ text, gran }: { text: string; gran?: boolean }) {
  return (
    <div className={`${gran ? "text-[14.5px]" : "text-[13px]"} leading-relaxed text-text-primary space-y-6`}>
      {text
        .split(/\n+/)
        .filter((p) => p.trim())
        .map((p, i) => (
          <p key={i}>
            <TextDestacat text={p.trim()} />
          </p>
        ))}
    </div>
  );
}

/** Una intervenció: qui parla, quan, en quin punt i què diu. */
const IntervencioTarja = memo(function IntervencioTarja({
  s,
  orador,
  font,
  actiu,
  rellotge,
  punt,
  onSalta,
  onObre,
  onMenu,
}: {
  s: VisorSegment;
  orador: VisorOrador | undefined;
  font: VisorFont | undefined;
  actiu: boolean;
  rellotge: boolean;
  punt: ReturnType<InfoPunt>;
  onSalta: (s: VisorSegment) => void;
  onObre: (s: VisorSegment) => void;
  onMenu?: (s: VisorSegment, e: React.MouseEvent) => void;
}) {
  const hora = etiquetaTemps(font, s.inici, rellotge);
  const nom = orador?.nom ?? s.oradorClau;
  const text = s.text?.trim() ?? "";
  return (
    <li
      className={`relative px-14 sm:px-16 py-12 [content-visibility:auto] [contain-intrinsic-size:auto_140px] ${actiu ? "bg-brand-light/60" : orador?.propi ? "bg-amber-50/40" : ""}`}
      aria-current={actiu ? "true" : undefined}
      onContextMenu={onMenu ? (e) => onMenu(s, e) : undefined}
    >
      {actiu && <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-brand" aria-hidden />}
      <div className="flex items-start gap-10">
        <OradorAvatar orador={orador} size={32} />
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-8">
            <p className="flex-1 min-w-0 flex flex-wrap items-center gap-x-6 gap-y-2">
              <span className="text-[13px] font-semibold text-text-primary">{nom}</span>
              <OradorGrup orador={orador} />
              {s.actuacio && <span className="text-[11px] text-text-tertiary">· {s.actuacio}</span>}
              {actiu && <span className="text-[10px] font-bold uppercase tracking-[1px] text-brand">Parla ara</span>}
            </p>
            <button
              type="button"
              onClick={() => onSalta(s)}
              aria-label={`Reprodueix la intervenció de ${nom} des de ${hora}`}
              className={`shrink-0 inline-flex items-center gap-4 h-[28px] px-8 rounded-pill text-[11.5px] font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                actiu ? "bg-brand text-white" : "bg-text-primary text-white hover:bg-slate-700"
              }`}
            >
              <Play size={9} className="fill-current" aria-hidden />
              {hora}
              <span className={`font-medium ${actiu ? "text-white/80" : "text-white/70"}`}>{formatDur(s.fi - s.inici)}</span>
            </button>
          </div>
          {orador?.carrec && <p className="text-[11.5px] text-text-secondary truncate mt-2">{orador.carrec}</p>}
          {punt && (
            <p className="mt-4 text-[11px] text-text-tertiary truncate" title={`${punt.nom}: ${punt.titol}`}>
              <span className="font-semibold text-text-secondary">{punt.nom}</span> · {punt.titol}
            </p>
          )}
          {text ? (
            <CosRetallat
              linies={3}
              className="mt-8"
              accions={
                <>
                  <BotoCopia text={`${nom} (${hora}): ${text}`} label={`Copia la intervenció de ${nom}`} />
                  <BotoTextComplet onClick={() => onObre(s)} label="Obre" />
                </>
              }
            >
              <TextIntervencio text={text} />
            </CosRetallat>
          ) : (
            <p className="mt-6 text-[12px] text-text-secondary">Encara no hi ha transcripció d&apos;aquesta intervenció. Reprodueix-la per escoltar-la.</p>
          )}
        </div>
      </div>
    </li>
  );
});

/** Text complet d'una intervenció en un panell lateral. */
function IntervencioDrawer({
  s,
  orador,
  hora,
  punt,
  font,
  onClose,
  onSalta,
}: {
  s: VisorSegment | null;
  orador: VisorOrador | undefined;
  hora: string;
  punt: ReturnType<InfoPunt>;
  font?: { label: string; href?: string | null } | null;
  onClose: () => void;
  onSalta: (s: VisorSegment) => void;
}) {
  const nom = orador?.nom ?? s?.oradorClau ?? "";
  return (
    <ContingutDrawer
      open={!!s}
      onClose={onClose}
      eyebrow={[hora, s?.actuacio, punt?.nom].filter(Boolean).join(" · ")}
      titol={nom}
      meta={
        <>
          <OradorGrup orador={orador} size="sm" />
          {orador?.carrec && <span className="text-[12px] text-text-secondary">{orador.carrec}</span>}
        </>
      }
      textCopia={s?.text ? `${nom} (${hora}): ${s.text}` : undefined}
      fonts={font?.href ? [{ label: font.label, href: font.href }] : []}
      accions={
        s ? (
          <button
            type="button"
            onClick={() => onSalta(s)}
            className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[12.5px] font-semibold hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-1"
          >
            <Play size={11} className="fill-white" aria-hidden /> Reprodueix des de {hora}
          </button>
        ) : undefined
      }
    >
      {punt && (
        <p className="mb-14 text-[12px] text-text-secondary">
          <span className="font-semibold text-text-primary">{punt.nom}</span> · {punt.titol}
        </p>
      )}
      {s?.text?.trim() ? <TextIntervencio text={s.text} gran /> : <p className="text-[13px] text-text-tertiary">Encara no hi ha transcripció d&apos;aquesta intervenció.</p>}
    </ContingutDrawer>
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
