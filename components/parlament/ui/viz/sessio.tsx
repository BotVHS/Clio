"use client";

/**
 * Detall de sessió: resum de resultats, ordre del dia estructurat (resultat
 * per punt i barra de vots), línia de temps d'intervencions del vídeo del
 * Canal Parlament (pista per grup, oradors, els nostres destacats, clic per
 * anar al minut) i temps de paraula per grup.
 */

import { useMemo, useRef, useState } from "react";
import { FileText, Play, Video } from "lucide-react";
import { StatusBadge } from "../badges";
import { HBarList, VoteBar, type BarDatum, type Vots } from "./charts";
import { GrupsInline, RefPill, TipologiaBadge, TramPill } from "./primitives";
import { VizEmptyState } from "./illustrations";
import { COLOR_SENSE_GRUP, resultatPunt, RESULTATS_PUNT, type GrupRef, type ResultatPunt } from "./tokens";
import { formatDurada, formatNum, formatRellotge, parseRellotge, plural } from "./format";
import { CosRetallat, TextDestacat } from "../contingut/Contingut";
import { etiquetaTipus, temaDeTitol } from "../contingut/cos";

// ─── Ordre del dia ────────────────────────────────────────────────────────────

export interface PuntOrdreView {
  ordre: number | string;
  titol: string;
  numExpedient?: string | null;
  tipologia?: string | null;
  /** «Debat i votació del dictamen», «Substanciació»... */
  tramit?: string | null;
  proponents?: GrupRef[];
  proponentsText?: string | null;
  resultat?: string | null;
  vots?: Vots | null;
  /** Publicacions de referència («BOPC, 272, 8», «Text presentat: BOPC, 272, 8» o amb enllaç) */
  refs?: Array<string | { text: string; href?: string | null }>;
  /** Iniciativa del grup propi */
  propi?: boolean;
  /** Segon del vídeo on comença el debat del punt */
  videoOffset?: number | null;
  href?: string | null;
  /** Cos de la iniciativa (què es pregunta / proposa), si es coneix */
  cos?: string | null;
}

/** «Pregunta al Govern sobre X» → { tipus: «Pregunta al Govern», tema: «X» } (o el títol sencer). */
export function temaIPunt(p: Pick<PuntOrdreView, "titol" | "tipologia" | "numExpedient">): { tipus: string | null; tema: string } {
  const tip = p.tipologia ?? p.numExpedient ?? null;
  if (!tip) return { tipus: null, tema: p.titol };
  const tema = temaDeTitol(p.titol, tip);
  return tema !== p.titol.trim() ? { tipus: etiquetaTipus(tip), tema } : { tipus: null, tema: p.titol };
}

/** Resum de resultats d'una sessió: «14 punts · 11 aprovats · 1 rebutjat». */
export function SessioResum({ punts, className = "" }: { punts: PuntOrdreView[]; className?: string }) {
  const counts = new Map<ResultatPunt, number>();
  for (const p of punts) {
    const r = resultatPunt(p.resultat).key;
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  const ordre: ResultatPunt[] = ["APROVAT", "REBUTJAT", "SUBSTANCIAT", "TINGUDA", "AJORNAT", "RETIRAT", "DECAIGUT", "ALTRE", "PENDENT"];
  const colors: Record<ResultatPunt, string> = { APROVAT: "#059669", REBUTJAT: "#dc2626", SUBSTANCIAT: "#0284c7", TINGUDA: "#0284c7", AJORNAT: "#d97706", RETIRAT: "#94a3b8", DECAIGUT: "#94a3b8", ALTRE: "#cbd5e1", PENDENT: "#e2e8f0" };
  const total = punts.length || 1;
  return (
    <div className={className}>
      <div className="flex h-[6px] rounded-full overflow-hidden gap-[2px]" role="img" aria-label={ordre.filter((k) => counts.get(k)).map((k) => `${counts.get(k)} ${RESULTATS_PUNT[k].label.toLowerCase()}`).join(", ")}>
        {ordre.map((k) => (counts.get(k) ? <span key={k} style={{ width: `${((counts.get(k) ?? 0) / total) * 100}%`, background: colors[k] }} /> : null))}
      </div>
      <p className="flex flex-wrap gap-x-12 gap-y-4 mt-8 text-[12px] text-text-secondary" aria-hidden>
        <span className="font-semibold text-text-primary">{plural(punts.length, "punt", "punts")}</span>
        {ordre
          .filter((k) => counts.get(k))
          .map((k) => (
            <span key={k} className="inline-flex items-center gap-4">
              <span className="w-[7px] h-[7px] rounded-full" style={{ background: colors[k] }} />
              <span className="tabular-nums font-semibold text-text-primary">{counts.get(k)}</span> {RESULTATS_PUNT[k].label.toLowerCase()}
              {(counts.get(k) ?? 0) !== 1 ? "s" : ""}
            </span>
          ))}
      </p>
    </div>
  );
}

/**
 * Ordre del dia com a agenda estructurada. Cada punt mostra tipologia,
 * expedient, tràmit, proponents, documents de referència i, si s'ha votat,
 * el resultat amb la barra de vots. `onSeek` afegeix «Mira el debat».
 */
export function OrdreDiaList({
  punts,
  onSeek,
  majoria,
  totalCambra = 135,
  horaInici,
  className = "",
}: {
  punts: PuntOrdreView[];
  onSeek?: (segons: number, punt: PuntOrdreView) => void;
  /** Hora de rellotge del segon 0 del vídeo («15:00:00»): els botons mostren l'hora real */
  horaInici?: string | null;
  /** Marca de majoria a la barra de vots (p. ex. 68) */
  majoria?: number;
  totalCambra?: number;
  className?: string;
}) {
  const base = parseRellotge(horaInici ?? "");
  const rellotge = (sec: number) => (base !== null ? formatRellotge(base + sec).padStart(8, "0").slice(0, 5) : formatRellotge(sec));
  if (punts.length === 0) return <VizEmptyState cas="sessio" compact title="Ordre del dia no publicat" text="Es publica a l'agenda uns dies abans de la sessió." />;
  return (
    <ol className={`divide-y divide-border ${className}`} aria-label="Ordre del dia">
      {punts.map((p) => {
        const r = p.resultat ? resultatPunt(p.resultat) : null;
        return (
          <li key={`${p.ordre}-${p.numExpedient ?? p.titol}`} className={`relative grid grid-cols-[32px_1fr] md:grid-cols-[32px_1fr_220px] gap-x-12 gap-y-8 py-14 ${p.propi ? "bg-amber-50/40 -mx-16 sm:-mx-20 px-16 sm:px-20" : ""}`}>
            {p.propi && <span aria-hidden className="absolute left-0 top-10 bottom-10 w-[3px] rounded-r-full bg-amber-400" />}
            <span
              className={`w-[28px] h-[28px] rounded-full inline-flex items-center justify-center text-[12px] font-bold tabular-nums ${
                p.propi ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300" : "bg-slate-100 text-text-secondary"
              }`}
              aria-label={`Punt ${p.ordre}`}
            >
              {p.ordre}
            </span>
            <div className="min-w-0">
              {(() => {
                const { tipus, tema } = temaIPunt(p);
                return (
                  <>
                    {tipus && <p className="text-[11px] font-semibold text-text-secondary leading-snug">{tipus}</p>}
                    <p className="text-[13.5px] font-semibold text-text-primary leading-snug" title={tipus ? p.titol : undefined}>
                      {p.href ? (
                        <a href={p.href} className="hover:underline underline-offset-2 decoration-slate-300">
                          {tema}
                        </a>
                      ) : (
                        tema
                      )}
                    </p>
                  </>
                );
              })()}
              {p.cos && (
                <CosRetallat linies={3} className="mt-6 pl-10 border-l-2 border-slate-200">
                  <p className="text-[12.5px] leading-relaxed text-text-secondary">
                    <TextDestacat text={p.cos} />
                  </p>
                </CosRetallat>
              )}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-4 mt-6">
                {(p.tipologia || p.numExpedient) && <TipologiaBadge valor={p.tipologia ?? p.numExpedient} compact />}
                {p.numExpedient && <TramPill num={p.numExpedient} />}
                {p.tramit && <span className="text-[11.5px] text-text-secondary">{p.tramit}</span>}
                {p.propi && <span className="text-[10.5px] font-bold uppercase tracking-[0.8px] text-amber-700">Iniciativa pròpia</span>}
              </div>
              {(p.proponents?.length || p.proponentsText) && (
                <div className="mt-6">
                  {p.proponents?.length ? <GrupsInline grups={p.proponents} max={6} /> : <span className="text-[11.5px] text-text-secondary">{p.proponentsText}</span>}
                </div>
              )}
              {(p.refs?.length || (onSeek && p.videoOffset !== null && p.videoOffset !== undefined)) && (
                <div className="flex flex-wrap items-center gap-4 mt-8">
                  {onSeek && p.videoOffset !== null && p.videoOffset !== undefined && (
                    <button
                      type="button"
                      onClick={() => onSeek(p.videoOffset as number, p)}
                      className="inline-flex items-center gap-4 h-[24px] px-8 rounded-pill bg-text-primary text-white text-[11px] font-semibold hover:bg-slate-700 transition-colors"
                      aria-label={`Mira el debat del punt ${p.ordre} (${rellotge(p.videoOffset)})`}
                    >
                      <Play size={10} className="fill-white" aria-hidden />
                      <span className="tabular-nums">{rellotge(p.videoOffset)}</span>
                    </button>
                  )}
                  {p.refs?.map((ref) => (typeof ref === "string" ? <RefPill key={ref} valor={ref} /> : <RefPill key={ref.text} valor={ref.text} href={ref.href} />))}
                </div>
              )}
            </div>
            <div className="col-start-2 md:col-start-3 md:row-start-1 min-w-0 md:pt-2">
              {r && (
                <div className="flex items-center gap-8 md:justify-end">
                  <StatusBadge tone={r.tone} dot size="xs">
                    {r.label}
                  </StatusBadge>
                  {p.vots && <span className="hidden md:inline text-[11px] text-text-tertiary tabular-nums">{formatNum(p.vots.favor + p.vots.contra + p.vots.abstencio)} vots</span>}
                </div>
              )}
              {p.vots && <VoteBar vots={p.vots} total={totalCambra} marker={majoria ? { value: majoria, label: `Majoria: ${majoria}` } : undefined} className="mt-8 max-w-[260px] md:ml-auto" />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ─── Vídeo: línia de temps d'intervencions ───────────────────────────────────

export interface IntervencioView {
  id: string;
  /** Segon d'inici dins del vídeo */
  inici: number;
  /** Durada en segons */
  durada: number;
  orador: string;
  grup?: GrupRef | null;
  /** «Exposició», «Rèplica», «Resposta»... */
  actuacio?: string | null;
  /** Diputat del grup propi */
  propi?: boolean;
  /** Membre del Govern (es pinta en gris pissarra) */
  govern?: boolean;
  /** Departament o càrrec (Govern, Mesa) */
  carrec?: string | null;
}

export interface MarcaPunt {
  offset: number;
  label: string;
  titol?: string;
}

/** Temps de paraula agregat per grup (els del Govern/Mesa, a part). */
export function tempsPerGrup(intervencions: IntervencioView[]): BarDatum[] {
  const m = new Map<string, BarDatum & { n: number }>();
  for (const it of intervencions) {
    const key = it.govern ? "__govern" : it.grup?.label ?? "__altres";
    const label = it.govern ? "Govern" : it.grup?.label ?? "Mesa i altres";
    const color = it.govern ? "#475569" : it.grup?.color ?? COLOR_SENSE_GRUP;
    const x = m.get(key) ?? { key, label, color, value: 0, n: 0, highlight: !!it.grup?.propi && !it.govern };
    x.value += it.durada;
    x.n += 1;
    m.set(key, x);
  }
  return Array.from(m.values())
    .sort((a, b) => b.value - a.value)
    .map(({ n, ...d }) => ({ ...d, valueLabel: formatDurada(d.value), detail: plural(n, "intervenció", "intervencions") }));
}

function tickStep(durada: number): number {
  if (durada <= 20 * 60) return 5 * 60;
  if (durada <= 90 * 60) return 15 * 60;
  if (durada <= 4 * 3600) return 30 * 60;
  return 3600;
}

/**
 * Línia de temps del vídeo d'una sessió. Pista horitzontal amb un segment per
 * intervenció (color del grup), franja de punts de l'ordre del dia, capçal de
 * reproducció i llegenda per grup que permet enfocar-ne un. Els segments són
 * botons amb focus itinerant (fletxes, Inici/Fi); Enter o clic → `onSeek`.
 */
export function VideoTimeline({
  intervencions,
  durada: duradaIn,
  current,
  onSeek,
  horaInici,
  punts,
  className = "",
}: {
  intervencions: IntervencioView[];
  /** Durada total del vídeo en segons (per defecte, el final de la darrera intervenció) */
  durada?: number;
  /** Posició actual de reproducció (segons) */
  current?: number | null;
  onSeek?: (segons: number, it?: IntervencioView) => void;
  /** Hora de rellotge del segon 0 («09:00:00») per rotular l'eix */
  horaInici?: string | null;
  punts?: MarcaPunt[];
  className?: string;
}) {
  const durada = Math.max(1, duradaIn ?? intervencions.reduce((m, i) => Math.max(m, i.inici + i.durada), 0));
  const base = parseRellotge(horaInici ?? "") ?? null;
  const [focusGrup, setFocusGrup] = useState<string | null>(null);
  const [nomesPropis, setNomesPropis] = useState(false);
  const [hover, setHover] = useState<IntervencioView | null>(null);
  const [focusIdx, setFocusIdx] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);

  const ordenades = useMemo(() => [...intervencions].sort((a, b) => a.inici - b.inici), [intervencions]);
  const grups = useMemo(() => tempsPerGrup(ordenades), [ordenades]);
  const propis = ordenades.filter((i) => i.propi);
  const keyDe = (i: IntervencioView) => (i.govern ? "__govern" : i.grup?.label ?? "__altres");
  const actiu = (i: IntervencioView) => (nomesPropis ? !!i.propi : focusGrup ? keyDe(i) === focusGrup : true);
  const rellotge = (s: number) => (base !== null ? formatRellotge(base + s).padStart(8, "0").slice(0, 5) : formatRellotge(s));
  const pct = (s: number) => `${(s / durada) * 100}%`;
  const step = tickStep(durada);
  const ticks = Array.from({ length: Math.floor(durada / step) + 1 }, (_, i) => i * step).filter((t) => t <= durada);

  if (ordenades.length === 0) {
    return <VizEmptyState cas="video" compact title="Encara no hi ha intervencions" text="Es carreguen del Canal Parlament quan el vídeo de la sessió és disponible." className={className} />;
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const n = ordenades.length;
    let next = focusIdx;
    if (e.key === "ArrowRight") next = Math.min(n - 1, focusIdx + 1);
    else if (e.key === "ArrowLeft") next = Math.max(0, focusIdx - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else return;
    e.preventDefault();
    setFocusIdx(next);
    setHover(ordenades[next]);
    trackRef.current?.querySelectorAll<HTMLButtonElement>("button[data-seg]")[next]?.focus();
  }

  const curIt = current !== null && current !== undefined ? ordenades.find((i) => current >= i.inici && current < i.inici + i.durada) : undefined;
  const info = hover ?? curIt ?? null;

  return (
    <div className={className}>
      {/* Llegenda / filtres */}
      <div className="flex flex-wrap items-center gap-6">
        <div role="group" aria-label="Enfoca un grup" className="flex flex-wrap items-center gap-4">
          {grups.map((g) => {
            const on = focusGrup === g.key && !nomesPropis;
            return (
              <button
                key={g.key}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setNomesPropis(false);
                  setFocusGrup(on ? null : g.key);
                }}
                className={`inline-flex items-center gap-5 h-[28px] px-8 rounded-pill border text-[11.5px] font-semibold transition-colors motion-reduce:transition-none ${
                  on ? "bg-text-primary border-text-primary text-white" : g.highlight ? "bg-amber-50 border-amber-300 text-text-primary" : "bg-surface border-border text-text-secondary hover:text-text-primary"
                }`}
              >
                <span className="w-[8px] h-[8px] rounded-full" style={{ background: g.color }} aria-hidden />
                {g.label}
              </button>
            );
          })}
        </div>
        {propis.length > 0 && (
          <button
            type="button"
            aria-pressed={nomesPropis}
            onClick={() => {
              setFocusGrup(null);
              setNomesPropis((v) => !v);
            }}
            className={`ml-auto inline-flex items-center gap-5 h-[28px] px-10 rounded-pill border text-[11.5px] font-bold transition-colors ${nomesPropis ? "bg-amber-500 border-amber-500 text-white" : "bg-surface border-amber-300 text-amber-800 hover:bg-amber-50"}`}
          >
            Només els nostres · {propis.length}
          </button>
        )}
      </div>

      {/* Pista */}
      <div className="relative mt-12 select-none">
        {punts && punts.length > 0 && (
          <div className="relative h-[18px] mb-4" aria-hidden>
            {punts.map((p, i) => {
              const fi = punts[i + 1]?.offset ?? durada;
              return (
                <span
                  key={`${p.offset}-${p.label}`}
                  title={p.titol ?? p.label}
                  className={`absolute top-0 h-full flex items-center px-4 text-[10px] font-bold text-text-secondary overflow-hidden whitespace-nowrap border-l border-slate-300 ${i % 2 ? "bg-slate-50" : "bg-slate-100/70"}`}
                  style={{ left: pct(p.offset), width: pct(fi - p.offset) }}
                >
                  {p.label}
                </span>
              );
            })}
          </div>
        )}
        <div
          ref={trackRef}
          role="group"
          aria-label={`Intervencions de la sessió (${ordenades.length}). Fletxes per recórrer-les, Enter per anar-hi.`}
          onKeyDown={onKeyDown}
          onMouseLeave={() => setHover(null)}
          className="relative h-[40px] rounded-small bg-slate-100 overflow-hidden"
        >
          {ordenades.map((it, i) => {
            const on = actiu(it);
            const color = it.govern ? "#475569" : it.grup?.color ?? COLOR_SENSE_GRUP;
            return (
              <button
                key={it.id}
                data-seg
                type="button"
                tabIndex={i === focusIdx ? 0 : -1}
                onClick={() => onSeek?.(it.inici, it)}
                onMouseEnter={() => setHover(it)}
                onFocus={() => {
                  setFocusIdx(i);
                  setHover(it);
                }}
                aria-label={`${rellotge(it.inici)} · ${it.orador}${it.grup ? ` (${it.grup.label})` : it.carrec ? ` (${it.carrec})` : ""}${it.actuacio ? ` · ${it.actuacio}` : ""} · ${formatDurada(it.durada, "s")}`}
                className={`absolute bottom-0 border-r border-white/90 transition-[opacity,height] duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary focus-visible:z-[2] ${
                  it.propi ? "h-full" : "h-[70%]"
                } ${on ? "opacity-100" : "opacity-[0.18]"} ${hover?.id === it.id ? "brightness-110 h-full" : ""}`}
                style={{ left: pct(it.inici), width: `max(3px, ${pct(it.durada)})`, background: color }}
              />
            );
          })}
          {/* Capçal */}
          {current !== null && current !== undefined && (
            <span aria-hidden className="absolute top-0 bottom-0 w-[2px] bg-text-primary z-[3] pointer-events-none transition-[left] duration-300 motion-reduce:transition-none" style={{ left: `calc(${pct(current)} - 1px)` }}>
              <span className="absolute -top-[1px] -left-[4px] w-[10px] h-[10px] rounded-full bg-text-primary ring-2 ring-white" />
            </span>
          )}
        </div>
        {/* Marques dels nostres */}
        <div className="relative h-[10px]" aria-hidden>
          {propis.map((it) => (
            <span key={it.id} className="absolute top-[2px] w-0 h-0 border-l-[4px] border-r-[4px] border-b-[6px] border-l-transparent border-r-transparent border-b-amber-500" style={{ left: `calc(${pct(it.inici + it.durada / 2)} - 4px)` }} />
          ))}
        </div>
        {/* Eix */}
        <div className="relative h-[16px] text-[10px] text-text-tertiary tabular-nums" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute top-0 -translate-x-1/2 first:translate-x-0" style={{ left: pct(t) }}>
              {rellotge(t)}
            </span>
          ))}
        </div>
      </div>

      {/* Detall de la intervenció enfocada o en reproducció */}
      <div className="mt-8 min-h-[52px] rounded-small border border-border bg-background/60 px-12 py-8 flex items-center gap-10" aria-live="polite">
        {info ? (
          <>
            <span className="w-[4px] self-stretch rounded-full shrink-0" style={{ background: info.govern ? "#475569" : info.grup?.color ?? COLOR_SENSE_GRUP }} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-text-primary truncate">
                {info.orador}
                {info.propi && <span className="ml-6 text-[10px] font-bold uppercase tracking-[0.8px] text-amber-700">Nostre</span>}
              </p>
              <p className="text-[11.5px] text-text-secondary truncate">
                {[info.actuacio, info.govern ? info.carrec : info.grup?.nom ?? info.grup?.label ?? info.carrec].filter(Boolean).join(" · ")}
              </p>
            </div>
            <span className="text-[11.5px] tabular-nums text-text-secondary whitespace-nowrap text-right">
              <span className="font-semibold text-text-primary">{rellotge(info.inici)}</span>
              <span className="block text-text-tertiary">{formatDurada(info.durada, "s")}</span>
            </span>
            {onSeek && (
              <button
                type="button"
                onClick={() => onSeek(info.inici, info)}
                aria-label={`Reprodueix la intervenció de ${info.orador}`}
                className="w-[32px] h-[32px] rounded-full bg-brand text-white inline-flex items-center justify-center hover:bg-brand-hover shrink-0"
              >
                <Play size={13} className="fill-white ml-[1px]" aria-hidden />
              </button>
            )}
          </>
        ) : (
          <p className="text-[12px] text-text-secondary flex items-center gap-6">
            <Video size={13} className="text-text-tertiary" aria-hidden />
            Passa per sobre de la pista o fes-hi clic per anar a una intervenció.
          </p>
        )}
      </div>
    </div>
  );
}

/** Llista d'intervencions (p. ex. només les nostres) amb botó per anar-hi. */
export function IntervencionsList({
  intervencions,
  onSeek,
  horaInici,
  current,
  className = "",
}: {
  intervencions: IntervencioView[];
  onSeek?: (segons: number, it: IntervencioView) => void;
  horaInici?: string | null;
  current?: number | null;
  className?: string;
}) {
  const base = parseRellotge(horaInici ?? "") ?? null;
  const rellotge = (s: number) => (base !== null ? formatRellotge(base + s).padStart(8, "0").slice(0, 5) : formatRellotge(s));
  if (intervencions.length === 0) return <VizEmptyState cas="video" compact bordered={false} title="Cap intervenció" />;
  return (
    <ul className={`divide-y divide-border ${className}`}>
      {intervencions.map((it) => {
        const playing = current !== null && current !== undefined && current >= it.inici && current < it.inici + it.durada;
        return (
          <li key={it.id} className="flex items-center gap-10 py-8">
            <span className="w-[3px] h-[28px] rounded-full shrink-0" style={{ background: it.govern ? "#475569" : it.grup?.color ?? COLOR_SENSE_GRUP }} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className={`text-[12.5px] truncate ${playing ? "font-bold text-brand" : "font-semibold text-text-primary"}`}>{it.orador}</p>
              <p className="text-[11px] text-text-secondary truncate">{[it.actuacio, it.grup?.label ?? it.carrec].filter(Boolean).join(" · ")}</p>
            </div>
            <span className="text-[11px] tabular-nums text-text-secondary text-right whitespace-nowrap">
              {rellotge(it.inici)}
              <span className="block text-text-tertiary">{formatDurada(it.durada)}</span>
            </span>
            {onSeek && (
              <button
                type="button"
                onClick={() => onSeek(it.inici, it)}
                aria-label={`Reprodueix la intervenció de ${it.orador} (${rellotge(it.inici)})`}
                className={`w-[32px] h-[32px] rounded-full inline-flex items-center justify-center shrink-0 transition-colors ${playing ? "bg-brand text-white" : "border border-border text-text-secondary hover:text-brand hover:border-brand/40"}`}
              >
                <Play size={12} className={playing ? "fill-white" : ""} aria-hidden />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Temps de paraula per grup (barres), el grup propi ressaltat. */
export function SpeakingTimeByGroup({ intervencions, className = "" }: { intervencions: IntervencioView[]; className?: string }) {
  const data = useMemo(() => tempsPerGrup(intervencions), [intervencions]);
  if (data.length === 0) return <VizEmptyState cas="video" compact bordered={false} title="Sense dades de temps de paraula" />;
  return <HBarList data={data} label="Temps de paraula per grup" showShare className={className} />;
}

/** Enllaços de documents d'una sessió (DSPC, transcripció provisional, vídeo). */
export function SessioDocuments({
  dspc,
  transcripcions = [],
  videoUrl,
  className = "",
}: {
  dspc?: { label: string; href?: string | null } | null;
  transcripcions?: Array<{ label: string; href: string; provisional?: boolean }>;
  videoUrl?: string | null;
  className?: string;
}) {
  const link = "inline-flex items-center gap-6 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary hover:border-slate-300 hover:shadow-card transition-[border-color,box-shadow]";
  return (
    <div className={`flex flex-wrap gap-6 ${className}`}>
      {dspc &&
        (dspc.href ? (
          <a href={dspc.href} target="_blank" rel="noreferrer" className={link}>
            <FileText size={13} className="text-violet-600" aria-hidden /> {dspc.label}
          </a>
        ) : (
          <span className={`${link} text-text-secondary`}>
            <FileText size={13} className="text-text-tertiary" aria-hidden /> {dspc.label} <span className="text-[10.5px] font-medium text-text-tertiary">(pendent)</span>
          </span>
        ))}
      {transcripcions.map((t) => (
        <a key={t.href} href={t.href} target="_blank" rel="noreferrer" className={link}>
          <FileText size={13} className="text-text-tertiary" aria-hidden /> {t.label}
          {t.provisional && <span className="text-[10px] font-semibold px-5 h-[16px] inline-flex items-center rounded-[4px] bg-amber-50 text-amber-800 border border-amber-200">En brut</span>}
        </a>
      ))}
      {videoUrl && (
        <a href={videoUrl} target="_blank" rel="noreferrer" className={link}>
          <Video size={13} className="text-red-600" aria-hidden /> Canal Parlament
        </a>
      )}
    </div>
  );
}
