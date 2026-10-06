"use client";

/**
 * Pestanya «Ordre del dia»: cada punt amb QUÈ es debat (tipus + tema, cos de
 * la iniciativa si n'hi ha, proponents), el minut d'inici, la durada, el
 * resultat i qui hi intervé. Clic al capçal → salta al debat; «Què s'hi ha
 * dit» obre un panell amb el text del punt i les intervencions transcrites.
 */

import Link from "next/link";
import { memo, useMemo, useState } from "react";
import { ArrowRight, Clock, MessagesSquare, Play } from "lucide-react";
import { StatusBadge } from "../ui";
import { resultatPunt, TipologiaBadge, VizEmptyState } from "../ui/viz";
import {
  BlocContingut, BotoCopia, ContingutDrawer, CosRetallat, ETIQUETES_CONTINGUT, TextDestacat, clauContingut, etiquetaTipus, temaDeTitol, type BlocCos,
} from "../ui/contingut";
import { etiquetaPunt, etiquetaTemps, formatDur, nomPunt, type PuntResolt } from "./logica";
import { AvatarPila, OradorAvatar, OradorGrup } from "./Orador";
import type { VisorFont, VisorOrador, VisorSegment } from "./tipus";

/** Tema del punt sense la fórmula de la tipologia, i l'etiqueta del tipus a part. */
function temaPunt(p: PuntResolt): { tipus: string | null; tema: string } {
  const tip = p.tipologia ?? p.numExpedient ?? null;
  const tema = tip ? temaDeTitol(p.titol, tip) : p.titol;
  return tema !== p.titol.trim() ? { tipus: etiquetaTipus(tip), tema } : { tipus: null, tema: p.titol };
}

/** Bloc «Què es debat» a partir del cos (si n'hi ha) o del títol. */
function blocPunt(p: PuntResolt): BlocCos {
  const tip = p.tipologia ?? p.numExpedient ?? null;
  const base = ETIQUETES_CONTINGUT[clauContingut(tip)];
  const cos = p.cos?.trim();
  return {
    clau: `punt-${p.clau}`,
    tipus: base.tipus,
    etiqueta: base.etiqueta === "Contingut" ? "Què es debat" : base.etiqueta,
    encapcalament: null,
    paragrafs: cos ? cos.split(/\n+/).map((x) => x.trim()).filter(Boolean) : [temaPunt(p).tema],
    punts: [],
    meta: p.proponents ? `Proposat per ${p.proponents}` : null,
    signatura: null,
    font: null,
    derivat: !cos,
  };
}

export function PanellOrdre({
  punts,
  fonts,
  actual,
  destacat,
  reproduint,
  oradorsPerPunt,
  rellotge,
  onSalta,
  segments = [],
  oradors,
  onSaltaSeg,
}: {
  punts: PuntResolt[];
  fonts: Map<string, VisorFont>;
  actual: string | null;
  destacat: string | null;
  reproduint: boolean;
  oradorsPerPunt: Map<string, VisorOrador[]>;
  rellotge: boolean;
  onSalta: (p: PuntResolt) => void;
  /** Intervencions (per mostrar què s'ha dit a cada punt) */
  segments?: VisorSegment[];
  oradors?: Map<string, VisorOrador>;
  onSaltaSeg?: (s: VisorSegment) => void;
}) {
  const [obert, setObert] = useState<PuntResolt | null>(null);
  const segsPerPunt = useMemo(() => {
    const m = new Map<string, VisorSegment[]>();
    for (const s of segments) {
      if (!s.punt) continue;
      const l = m.get(s.punt) ?? [];
      l.push(s);
      m.set(s.punt, l);
    }
    return m;
  }, [segments]);

  if (punts.length === 0) {
    return <VizEmptyState cas="sessio" compact bordered={false} title="Ordre del dia no disponible" text="Es publica a l'agenda uns dies abans de la sessió." />;
  }
  return (
    <>
      <ol className="divide-y divide-border" aria-label="Punts de l'ordre del dia">
        {punts.map((p) => (
          <PuntItem
            key={p.clau}
            p={p}
            font={p.fontIdR ? fonts.get(p.fontIdR) : undefined}
            actiu={actual === p.clau}
            destacat={destacat === p.clau}
            reproduint={reproduint}
            oradors={oradorsPerPunt.get(p.clau) ?? []}
            nSegs={segsPerPunt.get(p.clau)?.length ?? 0}
            rellotge={rellotge}
            onSalta={onSalta}
            onObre={setObert}
          />
        ))}
      </ol>
      <PuntDrawer
        p={obert}
        segs={obert ? segsPerPunt.get(obert.clau) ?? [] : []}
        oradors={oradors}
        fonts={fonts}
        rellotge={rellotge}
        onClose={() => setObert(null)}
        onSalta={(p) => {
          setObert(null);
          onSalta(p);
        }}
        onSaltaSeg={
          onSaltaSeg
            ? (s) => {
                setObert(null);
                onSaltaSeg(s);
              }
            : undefined
        }
      />
    </>
  );
}

const PuntItem = memo(function PuntItem({
  p,
  font,
  actiu,
  destacat,
  reproduint,
  oradors,
  nSegs,
  rellotge,
  onSalta,
  onObre,
}: {
  p: PuntResolt;
  font: VisorFont | undefined;
  actiu: boolean;
  destacat: boolean;
  reproduint: boolean;
  oradors: VisorOrador[];
  nSegs: number;
  rellotge: boolean;
  onSalta: (p: PuntResolt) => void;
  onObre: (p: PuntResolt) => void;
}) {
  const r = p.resultat ? resultatPunt(p.resultat) : null;
  const teTemps = p.iniciR !== null;
  const durada = teTemps && p.fiR !== null ? (p.fiR as number) - (p.iniciR as number) : null;
  const hora = teTemps ? etiquetaTemps(font, p.iniciR as number, rellotge) : null;
  const { tipus, tema } = temaPunt(p);
  return (
    <li
      id={`visor-punt-${p.clau}`}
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
        className="w-full text-left grid grid-cols-[28px_1fr] gap-x-10 px-14 sm:px-16 pt-12 pb-6 hover:bg-background/70 disabled:hover:bg-transparent disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/50"
        aria-label={`${nomPunt(p)}: ${p.titol}${hora ? `. Anar al debat (${hora})` : ". Sense marca de temps"}`}
      >
        <span
          className={`mt-[1px] w-[28px] h-[28px] rounded-full inline-flex items-center justify-center text-[12px] font-bold tabular-nums ${
            actiu ? "bg-brand text-white" : p.propi ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300" : "bg-slate-100 text-text-secondary"
          }`}
          aria-hidden
        >
          {etiquetaPunt(p)}
        </span>
        <span className="min-w-0 block">
          {tipus && <span className="block text-[11px] font-semibold text-text-secondary leading-snug">{tipus}</span>}
          <span className="block text-[13.5px] font-semibold text-text-primary leading-snug">{tema}</span>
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
        </span>
      </button>

      {/* Contingut del punt (fora del botó: té els seus propis controls) */}
      <div className="pl-[52px] sm:pl-[54px] pr-14 sm:pr-16 pb-10">
        {p.proponents && <p className="text-[11.5px] text-text-secondary">Proposat per <span className="font-medium text-text-primary">{p.proponents}</span>{p.tramit ? ` · ${p.tramit}` : ""}</p>}
        {!p.proponents && p.tramit && <p className="text-[11.5px] text-text-secondary">{p.tramit}</p>}
        {p.cos && (
          <CosRetallat linies={3} className="mt-6 pl-10 border-l-2 border-slate-200">
            <p className="text-[12.5px] leading-relaxed text-text-secondary">
              <TextDestacat text={p.cos} />
            </p>
          </CosRetallat>
        )}
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4 mt-6">
          {(p.tipologia || p.numExpedient) && <TipologiaBadge valor={p.tipologia ?? p.numExpedient} compact />}
          {p.propi && <span className="text-[10px] font-bold uppercase tracking-[0.8px] text-amber-800">Iniciativa pròpia</span>}
          {oradors.length > 0 && <AvatarPila oradors={oradors} />}
          <span className="ml-auto flex items-center gap-2 -mr-6">
            <button
              type="button"
              onClick={() => onObre(p)}
              className="inline-flex items-center gap-4 min-h-[32px] px-6 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <MessagesSquare size={13} aria-hidden />
              {nSegs > 0 ? `Què s'hi ha dit (${nSegs})` : "Detall"}
            </button>
            {p.href && (
              <Link
                href={p.href}
                className="inline-flex items-center gap-4 min-h-[32px] px-6 rounded-small text-[12px] font-semibold text-text-secondary hover:text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                Fitxa <ArrowRight size={12} aria-hidden />
              </Link>
            )}
          </span>
        </div>
      </div>
    </li>
  );
});

/** Panell lateral d'un punt: què es debat i què hi ha dit cada orador. */
function PuntDrawer({
  p,
  segs,
  oradors,
  fonts,
  rellotge,
  onClose,
  onSalta,
  onSaltaSeg,
}: {
  p: PuntResolt | null;
  segs: VisorSegment[];
  oradors?: Map<string, VisorOrador>;
  fonts: Map<string, VisorFont>;
  rellotge: boolean;
  onClose: () => void;
  onSalta: (p: PuntResolt) => void;
  onSaltaSeg?: (s: VisorSegment) => void;
}) {
  const r = p?.resultat ? resultatPunt(p.resultat) : null;
  const bloc = p ? blocPunt(p) : null;
  const textCopia = p
    ? [p.titol, p.cos, ...segs.filter((s) => s.text?.trim()).map((s) => `${oradors?.get(s.oradorClau)?.nom ?? s.oradorClau}: ${s.text?.trim()}`)].filter(Boolean).join("\n\n")
    : undefined;
  return (
    <ContingutDrawer
      open={!!p}
      onClose={onClose}
      eyebrow={p ? [nomPunt(p), p.numExpedient].filter(Boolean).join(" · ") : undefined}
      titol={p?.titol ?? ""}
      meta={
        p ? (
          <>
            {(p.tipologia || p.numExpedient) && <TipologiaBadge valor={p.tipologia ?? p.numExpedient} />}
            {r && (
              <StatusBadge tone={r.tone} dot size="xs">
                {r.label}
              </StatusBadge>
            )}
            {p.tramit && <span className="text-[12px] text-text-secondary">{p.tramit}</span>}
          </>
        ) : undefined
      }
      textCopia={textCopia}
      accions={
        <>
          {p?.href && (
            <Link href={p.href} className="inline-flex items-center gap-6 h-[34px] px-12 rounded-small border border-border bg-surface text-[12.5px] font-semibold text-text-primary hover:border-slate-300 hover:bg-slate-50">
              Fitxa de la iniciativa <ArrowRight size={13} aria-hidden />
            </Link>
          )}
          {p && p.iniciR !== null && (
            <button
              type="button"
              onClick={() => onSalta(p)}
              className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[12.5px] font-semibold hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-1"
            >
              <Play size={11} className="fill-white" aria-hidden /> Mira el debat
            </button>
          )}
        </>
      }
    >
      {bloc && <BlocContingut b={bloc} retallat={false} gran />}
      <section aria-label="Intervencions del punt" className="mt-20">
        <p className="text-[10.5px] font-bold uppercase tracking-[1.5px] text-text-secondary">
          Què s&apos;hi ha dit <span className="normal-case tracking-normal font-medium text-text-tertiary">· {segs.length}</span>
        </p>
        {segs.length === 0 ? (
          <p className="mt-8 text-[12.5px] text-text-tertiary">Encara no hi ha intervencions vinculades a aquest punt.</p>
        ) : (
          <ol className="mt-8 space-y-14">
            {segs.map((s) => {
              const o = oradors?.get(s.oradorClau);
              const nom = o?.nom ?? s.oradorClau;
              const hora = etiquetaTemps(fonts.get(s.fontId), s.inici, rellotge);
              return (
                <li key={s.id} className="flex gap-10">
                  <OradorAvatar orador={o} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-6">
                      <p className="flex-1 min-w-0 flex flex-wrap items-center gap-x-6 gap-y-2">
                        <span className="text-[13px] font-semibold text-text-primary">{nom}</span>
                        <OradorGrup orador={o} />
                        {s.actuacio && <span className="text-[11px] text-text-tertiary">· {s.actuacio}</span>}
                      </p>
                      {onSaltaSeg && (
                        <button
                          type="button"
                          onClick={() => onSaltaSeg(s)}
                          aria-label={`Reprodueix la intervenció de ${nom} des de ${hora}`}
                          className="shrink-0 inline-flex items-center gap-4 h-[28px] px-8 rounded-pill bg-text-primary text-white text-[11px] font-semibold tabular-nums hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                        >
                          <Play size={9} className="fill-current" aria-hidden /> {hora}
                        </button>
                      )}
                    </div>
                    {s.text?.trim() ? (
                      <CosRetallat linies={4} className="mt-4" accions={<BotoCopia text={`${nom} (${hora}): ${s.text.trim()}`} label={`Copia la intervenció de ${nom}`} />}>
                        <div className="text-[13px] leading-relaxed text-text-primary space-y-6">
                          {s.text.split(/\n+/).filter((x) => x.trim()).map((x, i) => (
                            <p key={i}>
                              <TextDestacat text={x.trim()} />
                            </p>
                          ))}
                        </div>
                      </CosRetallat>
                    ) : (
                      <p className="mt-4 text-[12px] text-text-tertiary">Sense transcripció · {formatDur(s.fi - s.inici)}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </ContingutDrawer>
  );
}
