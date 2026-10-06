"use client";

/**
 * Agenda parlamentària: targeta de sessió (color de l'òrgan, hora, lloc,
 * avanç de l'ordre del dia, «hi som», directe), vista setmanal (escriptori),
 * llista per dies (mòbil) i mini-calendari mensual amb punts per òrgan.
 */

import Link from "next/link";
import { useMemo } from "react";
import { ChevronLeft, ChevronRight, Clock3, MapPin, CircleX } from "lucide-react";
import { HiSomMarker, LiveBadge, VideoBadge } from "./primitives";
import { VizEmptyState } from "./illustrations";
import { organ, tipologia, type GrupRef } from "./tokens";
import { temaDeTitol } from "../contingut/cos";
import { clauDia, formatData, formatDiaSetmana, formatMes, inicSetmana, mateixDia, sumaDies, toDate } from "./format";

export interface AgendaEvent {
  id: string;
  /** Dia (AAAA-MM-DD) */
  dia: string;
  /** "10:00"; null si és «Pendent» */
  hora: string | null;
  /** Hora condicionada («En acabar la sessió núm. 135 de la Mesa») */
  condicio?: string | null;
  titol: string;
  organ?: { nom: string; sigla?: string | null; tipus?: string | null } | null;
  /** SESSIO | PREMSA | INSTITUCIONAL | REUNIO */
  categoria?: string | null;
  lloc?: string | null;
  caracter?: string | null;
  ordreDia?: Array<{ ordre: number | string; titol: string; numExpedient?: string | null; propi?: boolean }>;
  /** El grup hi és (true) o el motiu («2 iniciatives pròpies», «Membres: 3») */
  hiSom?: boolean | string;
  directe?: boolean;
  urlDirecte?: string | null;
  /** CONVOCADA, CELEBRADA/TINGUDA, SUSPESA/CANCELLADA */
  estat?: string | null;
  href?: string | null;
}

function organDe(e: AgendaEvent) {
  return organ(e.organ?.tipus ?? e.organ?.nom ?? (e.categoria === "PREMSA" ? "PREMSA" : e.categoria === "INSTITUCIONAL" ? "INSTITUCIONAL" : e.titol));
}

function ordenaEvents(a: AgendaEvent, b: AgendaEvent): number {
  if (a.dia !== b.dia) return a.dia < b.dia ? -1 : 1;
  if (a.hora === b.hora) return 0;
  if (a.hora === null) return 1;
  if (b.hora === null) return -1;
  return a.hora < b.hora ? -1 : 1;
}

// ─── Targeta de sessió ────────────────────────────────────────────────────────

/**
 * Targeta d'una sessió o acte. `variant="compact"` per a la vista setmanal;
 * `full` per a llistes i laterals (amb l'avanç de l'ordre del dia).
 */
export function SessioCard({
  e,
  variant = "full",
  grupPropi,
  maxPunts = 3,
  onOpen,
  className = "",
}: {
  e: AgendaEvent;
  variant?: "full" | "compact";
  grupPropi?: GrupRef | null;
  maxPunts?: number;
  onOpen?: (e: AgendaEvent) => void;
  className?: string;
}) {
  const o = organDe(e);
  const cancel = e.estat === "CANCELLADA" || e.estat === "SUSPESA";
  const Icon = o.icon;
  const compact = variant === "compact";
  const hiSomText = typeof e.hiSom === "string" ? e.hiSom : undefined;
  // Dins d'una targeta clicable no hi pot haver enllaços niats
  const interactiu = !!onOpen || !!e.href;
  const contingut = (
    <>
      <span aria-hidden className="absolute left-0 top-0 bottom-0 w-[3px] rounded-l-small" style={{ background: o.color }} />
      <div className="flex items-start gap-8">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-6 text-[11px] text-text-secondary">
            <span className={`inline-flex items-center gap-3 font-bold tabular-nums ${e.hora ? "text-text-primary" : "text-amber-700"}`}>
              <Clock3 size={11} aria-hidden className="text-text-tertiary" />
              {e.hora ?? "Pendent"}
            </span>
            <span className={`inline-flex items-center gap-3 h-[16px] px-5 rounded-[4px] text-[10px] font-semibold ${o.cls}`}>
              <Icon size={10} aria-hidden />
              {e.organ?.sigla ?? o.curt}
            </span>
          </p>
          <p className={`mt-4 text-text-primary leading-snug ${compact ? "text-[12px] font-semibold line-clamp-3" : "text-[13px] font-semibold line-clamp-2"} ${cancel ? "line-through text-text-tertiary" : ""}`} title={e.titol}>
            {e.titol}
          </p>
        </div>
      </div>
      {!e.hora && e.condicio && !compact && <p className="text-[11px] text-amber-800 mt-4 leading-snug">{e.condicio}</p>}
      {(e.lloc || (!compact && e.caracter)) && (
        <p className="flex items-center gap-4 mt-4 text-[11px] text-text-secondary min-w-0">
          {e.lloc && (
            <>
              <MapPin size={11} aria-hidden className="text-text-tertiary shrink-0" />
              <span className="truncate">{e.lloc}</span>
            </>
          )}
          {!compact && e.caracter && <span className="truncate text-text-tertiary">· {e.caracter}</span>}
        </p>
      )}
      {!compact && e.ordreDia && e.ordreDia.length > 0 && (
        <ol className="mt-8 pt-8 border-t border-border space-y-3">
          {e.ordreDia.slice(0, maxPunts).map((p) => (
            <li key={p.ordre} className="flex gap-6 text-[11.5px] leading-snug">
              <span className="w-[16px] shrink-0 text-right font-semibold tabular-nums text-text-tertiary">{p.ordre}</span>
              <span className={`line-clamp-2 min-w-0 ${p.propi ? "font-semibold text-text-primary" : "text-text-secondary"}`} title={p.titol}>
                {p.propi && <span className="inline-block w-[6px] h-[6px] rounded-full bg-amber-500 mr-4 align-middle" aria-label="Iniciativa pròpia" />}
                {(() => {
                  // El tema primer: «Pregunta al Govern sobre X» → «PO · X»
                  const tip = p.numExpedient ?? null;
                  const tema = tip ? temaDeTitol(p.titol, tip) : p.titol;
                  return tema !== p.titol.trim() ? (
                    <>
                      <span className="font-semibold" style={{ color: tipologia(tip).color }}>{tipologia(tip).sigla}</span>
                      <span className="text-text-tertiary"> · </span>
                      <span className="text-text-primary">{tema}</span>
                    </>
                  ) : (
                    p.titol
                  );
                })()}
              </span>
            </li>
          ))}
          {e.ordreDia.length > maxPunts && <li className="pl-[22px] text-[11px] text-text-tertiary">+{e.ordreDia.length - maxPunts} punts més</li>}
        </ol>
      )}
      {(e.hiSom || e.directe || e.urlDirecte || cancel) && (
        <div className="flex flex-wrap items-center gap-4 mt-8">
          {cancel && (
            <span className="inline-flex items-center gap-3 h-[18px] px-6 rounded-pill bg-red-50 border border-red-200 text-[10px] font-semibold text-red-700">
              <CircleX size={10} aria-hidden /> {e.estat === "SUSPESA" ? "Suspesa" : "Desconvocada"}
            </span>
          )}
          {e.hiSom && <HiSomMarker grup={grupPropi} size="xs" title={hiSomText} label={compact || !hiSomText ? "Hi som" : `Hi som · ${hiSomText}`} />}
          {e.directe ? <LiveBadge href={interactiu ? null : e.urlDirecte} /> : e.urlDirecte && !compact ? <VideoBadge href={interactiu ? null : e.urlDirecte} /> : null}
        </div>
      )}
    </>
  );
  const cls = `relative block w-full text-left rounded-small border bg-surface pl-12 pr-10 py-9 transition-[box-shadow,border-color] motion-reduce:transition-none ${
    e.hiSom ? "border-amber-200 shadow-[0_0_0_1px_rgba(251,191,36,0.25)]" : "border-border"
  } ${e.directe ? "ring-1 ring-red-200" : ""} ${cancel ? "opacity-70" : ""} ${className}`;
  if (onOpen) {
    return (
      <button type="button" onClick={() => onOpen(e)} className={`${cls} hover:border-slate-300 hover:shadow-card-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand/20`}>
        {contingut}
      </button>
    );
  }
  if (e.href) {
    return (
      <Link href={e.href} className={`${cls} hover:border-slate-300 hover:shadow-card-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand/20`}>
        {contingut}
      </Link>
    );
  }
  return <div className={cls}>{contingut}</div>;
}

// ─── Vista setmanal ───────────────────────────────────────────────────────────

/** Capçalera de navegació de setmana / mes (anterior, avui, següent). */
export function PeriodNav({
  label,
  onPrev,
  onNext,
  onToday,
  prevLabel = "Setmana anterior",
  nextLabel = "Setmana següent",
  right,
}: {
  label: React.ReactNode;
  onPrev?: () => void;
  onNext?: () => void;
  onToday?: () => void;
  prevLabel?: string;
  nextLabel?: string;
  right?: React.ReactNode;
}) {
  const btn = "inline-flex items-center justify-center w-[32px] h-[32px] rounded-small border border-border bg-surface text-text-secondary hover:text-text-primary hover:border-slate-300 transition-colors";
  return (
    <div className="flex flex-wrap items-center gap-8">
      <div className="inline-flex items-center gap-4">
        {onPrev && (
          <button type="button" onClick={onPrev} aria-label={prevLabel} className={btn}>
            <ChevronLeft size={15} aria-hidden />
          </button>
        )}
        {onNext && (
          <button type="button" onClick={onNext} aria-label={nextLabel} className={btn}>
            <ChevronRight size={15} aria-hidden />
          </button>
        )}
      </div>
      <h3 className="text-[15px] font-semibold text-text-primary first-letter:uppercase" aria-live="polite">
        {label}
      </h3>
      {onToday && (
        <button type="button" onClick={onToday} className="h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:border-slate-300 transition-colors">
          Avui
        </button>
      )}
      {right && <div className="ml-auto flex items-center gap-8">{right}</div>}
    </div>
  );
}

/** Text del rang d'una setmana: «5 – 11 d’octubre de 2026». */
export function labelSetmana(dilluns: Date): string {
  const fi = sumaDies(dilluns, 6);
  const mateixMes = dilluns.getMonth() === fi.getMonth();
  const a = dilluns.toLocaleDateString("ca-ES", mateixMes ? { day: "numeric" } : { day: "numeric", month: "short" });
  const b = fi.toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" });
  return `${a} – ${b}`;
}

/**
 * Vista setmanal (a partir de `md`): una columna per dia laborable (i cap de
 * setmana si hi ha actes), avui ressaltat. A mòbil mostra `AgendaList`.
 */
export function AgendaWeek({
  events,
  setmana,
  ara = new Date(),
  grupPropi,
  onOpen,
  onPrev,
  onNext,
  onToday,
  toolbarRight,
  className = "",
}: {
  events: AgendaEvent[];
  /** Qualsevol dia de la setmana a mostrar */
  setmana: Date | string;
  ara?: Date;
  grupPropi?: GrupRef | null;
  onOpen?: (e: AgendaEvent) => void;
  onPrev?: () => void;
  onNext?: () => void;
  onToday?: () => void;
  toolbarRight?: React.ReactNode;
  className?: string;
}) {
  const dilluns = inicSetmana(setmana);
  const perDia = useMemo(() => {
    const m = new Map<string, AgendaEvent[]>();
    for (const e of [...events].sort(ordenaEvents)) {
      const l = m.get(e.dia) ?? [];
      l.push(e);
      m.set(e.dia, l);
    }
    return m;
  }, [events]);
  const dies = Array.from({ length: 7 }, (_, i) => sumaDies(dilluns, i));
  const capDeSetmana = dies.slice(5).some((d) => (perDia.get(clauDia(d))?.length ?? 0) > 0);
  const visibles = capDeSetmana ? dies : dies.slice(0, 5);
  const delaSetmana = events.filter((e) => visibles.some((d) => clauDia(d) === e.dia));

  return (
    <div className={className}>
      <PeriodNav label={labelSetmana(dilluns)} onPrev={onPrev} onNext={onNext} onToday={onToday} right={toolbarRight} />
      {delaSetmana.length === 0 ? (
        <VizEmptyState cas="agenda" className="mt-12" title="Cap sessió convocada aquesta setmana" text="L'agenda del Parlament es publica habitualment el divendres anterior." />
      ) : (
        <>
          <div className={`hidden md:grid ${capDeSetmana ? "grid-cols-7" : "grid-cols-5"} gap-8 mt-12`}>
            {visibles.map((d) => {
              const avui = mateixDia(d, ara);
              const passat = d < new Date(ara.getFullYear(), ara.getMonth(), ara.getDate());
              const items = perDia.get(clauDia(d)) ?? [];
              return (
                <section key={clauDia(d)} aria-label={formatData(d, { llarg: true, diaSetmana: true })} className={`min-w-0 rounded-card border ${avui ? "border-brand/30 bg-brand-light/40" : "border-border bg-background/60"} p-6`}>
                  <header className="flex items-baseline gap-6 px-4 pt-2 pb-8">
                    <span className={`text-[11px] font-bold uppercase tracking-[1px] ${avui ? "text-brand" : "text-text-secondary"}`}>{formatDiaSetmana(d, true).replace(".", "")}</span>
                    <span className={`text-[18px] font-bold tabular-nums leading-none ${avui ? "text-brand" : passat ? "text-text-tertiary" : "text-text-primary"}`}>{d.getDate()}</span>
                    {avui && <span className="ml-auto text-[10px] font-bold uppercase tracking-[1px] text-brand">Avui</span>}
                    {!avui && items.length > 0 && <span className="ml-auto text-[10.5px] font-semibold text-text-tertiary tabular-nums">{items.length}</span>}
                  </header>
                  <div className={`space-y-6 ${passat ? "opacity-80" : ""}`}>
                    {items.length === 0 ? (
                      <p className="px-4 py-10 text-[11px] text-text-tertiary text-center">Sense activitat</p>
                    ) : (
                      items.map((e) => <SessioCard key={e.id} e={e} variant="compact" grupPropi={grupPropi} onOpen={onOpen} />)
                    )}
                  </div>
                </section>
              );
            })}
          </div>
          <AgendaList events={delaSetmana} ara={ara} grupPropi={grupPropi} onOpen={onOpen} className="md:hidden mt-12" />
        </>
      )}
    </div>
  );
}

// ─── Llista per dies (mòbil) ──────────────────────────────────────────────────

/** Llista d'actes agrupada per dia amb capçalera enganxosa. */
export function AgendaList({
  events,
  ara = new Date(),
  grupPropi,
  onOpen,
  className = "",
}: {
  events: AgendaEvent[];
  ara?: Date;
  grupPropi?: GrupRef | null;
  onOpen?: (e: AgendaEvent) => void;
  className?: string;
}) {
  const grups = useMemo(() => {
    const m = new Map<string, AgendaEvent[]>();
    for (const e of [...events].sort(ordenaEvents)) {
      const l = m.get(e.dia) ?? [];
      l.push(e);
      m.set(e.dia, l);
    }
    return Array.from(m.entries());
  }, [events]);
  if (grups.length === 0) return <VizEmptyState cas="agenda" className={className} title="Sense actes en aquest període" />;
  return (
    <div className={`space-y-14 ${className}`}>
      {grups.map(([dia, items]) => {
        const avui = mateixDia(dia, ara);
        return (
          <section key={dia} aria-label={formatData(dia, { llarg: true, diaSetmana: true })}>
            <h4 className="sticky top-0 z-[1] -mx-4 px-4 py-6 bg-background/95 backdrop-blur-sm flex items-baseline gap-8">
              <span className={`text-[13px] font-bold first-letter:uppercase ${avui ? "text-brand" : "text-text-primary"}`}>{formatDiaSetmana(dia)}</span>
              <span className="text-[12px] text-text-secondary">{formatData(dia, { llarg: true })}</span>
              {avui && <span className="text-[10px] font-bold uppercase tracking-[1px] text-brand">Avui</span>}
              <span className="ml-auto text-[11px] text-text-tertiary tabular-nums">{items.length}</span>
            </h4>
            <div className="space-y-8 mt-4">
              {items.map((e) => (
                <SessioCard key={e.id} e={e} grupPropi={grupPropi} onOpen={onOpen} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ─── Mini-calendari ───────────────────────────────────────────────────────────

/**
 * Mini-calendari mensual. Cada dia mostra fins a 3 punts del color dels
 * òrgans que s'hi reuneixen; el seleccionat va en sòlid, avui amb anell.
 */
export function MiniCalendar({
  mes,
  events,
  seleccionat,
  ara = new Date(),
  onSelect,
  onMonthChange,
  className = "",
}: {
  /** Qualsevol dia del mes a mostrar */
  mes: Date | string;
  events: Pick<AgendaEvent, "dia" | "organ" | "categoria" | "titol" | "hiSom">[];
  seleccionat?: Date | string | null;
  ara?: Date;
  onSelect?: (dia: Date) => void;
  onMonthChange?: (delta: -1 | 1) => void;
  className?: string;
}) {
  const m = toDate(mes);
  const primer = new Date(m.getFullYear(), m.getMonth(), 1);
  const inici = inicSetmana(primer);
  const dies = Array.from({ length: 42 }, (_, i) => sumaDies(inici, i));
  const setmanes = dies[35].getMonth() !== m.getMonth() ? 5 : 6;
  const perDia = useMemo(() => {
    const map = new Map<string, { colors: string[]; hiSom: boolean; n: number }>();
    for (const e of events) {
      const o = organ(e.organ?.tipus ?? e.organ?.nom ?? (e.categoria === "PREMSA" ? "PREMSA" : e.titol));
      const x = map.get(e.dia) ?? { colors: [], hiSom: false, n: 0 };
      if (!x.colors.includes(o.color)) x.colors.push(o.color);
      x.hiSom ||= !!e.hiSom;
      x.n += 1;
      map.set(e.dia, x);
    }
    return map;
  }, [events]);
  const capçalera = ["dl", "dt", "dc", "dj", "dv", "ds", "dg"];
  return (
    <div className={`rounded-card border border-border bg-surface shadow-card p-12 ${className}`}>
      <div className="flex items-center gap-4 mb-8">
        <p className="flex-1 text-[13px] font-semibold text-text-primary first-letter:uppercase pl-4" aria-live="polite">{formatMes(m)}</p>
        {onMonthChange && (
          <>
            <button type="button" onClick={() => onMonthChange(-1)} aria-label="Mes anterior" className="w-[32px] h-[32px] inline-flex items-center justify-center rounded-small text-text-secondary hover:bg-slate-100">
              <ChevronLeft size={15} aria-hidden />
            </button>
            <button type="button" onClick={() => onMonthChange(1)} aria-label="Mes següent" className="w-[32px] h-[32px] inline-flex items-center justify-center rounded-small text-text-secondary hover:bg-slate-100">
              <ChevronRight size={15} aria-hidden />
            </button>
          </>
        )}
      </div>
      <div role="grid" aria-label={`Calendari de ${formatMes(m)}`} className="grid grid-cols-7 gap-y-2">
        <div role="row" className="contents">
          {capçalera.map((c) => (
            <span role="columnheader" key={c} className="text-center text-[10px] font-bold uppercase tracking-[0.8px] text-text-tertiary pb-4">
              {c}
            </span>
          ))}
        </div>
        {Array.from({ length: setmanes }, (_, w) => (
          <div role="row" className="contents" key={w}>
            {dies.slice(w * 7, w * 7 + 7).map((d) => {
              const fora = d.getMonth() !== m.getMonth();
              const info = perDia.get(clauDia(d));
              const sel = seleccionat ? mateixDia(d, seleccionat) : false;
              const avui = mateixDia(d, ara);
              const finde = d.getDay() === 0 || d.getDay() === 6;
              return (
                <span role="gridcell" key={clauDia(d)} aria-selected={sel || undefined} className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => onSelect?.(d)}
                    disabled={!onSelect}
                    aria-label={`${formatData(d, { llarg: true, diaSetmana: true })}${info ? `, ${info.n} ${info.n === 1 ? "acte" : "actes"}` : ""}`}
                    className={`relative w-[34px] h-[34px] rounded-small flex flex-col items-center justify-center text-[12px] tabular-nums transition-colors motion-reduce:transition-none ${
                      sel
                        ? "bg-brand text-white font-bold"
                        : avui
                          ? "ring-1 ring-inset ring-brand text-brand font-bold"
                          : fora
                            ? "text-text-tertiary/60"
                            : finde
                              ? "text-text-tertiary"
                              : "text-text-primary hover:bg-slate-100"
                    } ${info && !sel ? "font-semibold" : ""}`}
                  >
                    {d.getDate()}
                    {info && (
                      <span className="absolute bottom-[4px] flex gap-[2px]" aria-hidden>
                        {info.colors.slice(0, 3).map((c) => (
                          <span key={c} className="w-[4px] h-[4px] rounded-full" style={{ background: sel ? "#fff" : c }} />
                        ))}
                      </span>
                    )}
                    {info?.hiSom && !sel && <span aria-hidden className="absolute top-[3px] right-[3px] w-[5px] h-[5px] rounded-full bg-amber-500" />}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
