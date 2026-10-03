"use client";

/**
 * Context del decret: terminis (línia de temps amb el que ja ha passat i el que
 * és imminent), fets i impacte (afectats, ubicacions) i base legal/connexions.
 */

import { BookOpen, CalendarClock, MapPin, Siren, Users } from "lucide-react";
import type { AnalisiDecretIA } from "@/lib/municipi-decrets-ia";
import { formatDia } from "../ui";
import { ETIQUETA_CLS, SECCIONS, Seccio, diesFins, textDies } from "./comu";

export function TerminisDecret({ terminis, dataDecret }: { terminis: AnalisiDecretIA["terminis"]; dataDecret: string | Date }) {
  const ara = new Date();
  const ordenats = [...terminis].sort((x, y) => (x.data ?? "9999").localeCompare(y.data ?? "9999"));
  const imminents = ordenats.filter((t) => t.data && diesFins(t.data, ara) >= 0 && diesFins(t.data, ara) <= 15).length;
  return (
    <Seccio
      id={SECCIONS.terminis}
      titol="Terminis"
      icon={<CalendarClock size={14} />}
      n={terminis.length}
      to={imminents ? "red" : "default"}
      subtitol={imminents ? `${imminents} ${imminents === 1 ? "termini vença" : "terminis vencen"} en els pròxims 15 dies` : `Decret signat el ${formatDia(dataDecret)}`}
    >
      <ol className="relative ml-6">
        <span className="absolute left-[5px] top-[8px] bottom-[8px] w-[2px] bg-slate-200" aria-hidden />
        {ordenats.map((t, i) => {
          const dies = t.data ? diesFins(t.data, ara) : null;
          const estat = dies == null ? "sense" : dies < 0 ? "passat" : dies <= 15 ? "imminent" : "futur";
          const dot = { sense: "bg-white border-2 border-slate-300", passat: "bg-slate-400", imminent: "bg-red-500 ring-4 ring-red-100", futur: "bg-sky-500" }[estat];
          const chip = {
            sense: "",
            passat: "text-text-tertiary",
            imminent: "text-red-700 font-semibold",
            futur: "text-sky-800",
          }[estat];
          return (
            <li key={i} className="relative pl-24 pb-14 last:pb-0">
              <span className={`absolute left-0 top-[5px] w-[12px] h-[12px] rounded-full ${dot}`} aria-hidden />
              <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
                {t.data ? (
                  <time dateTime={t.data} className="text-[13px] font-semibold tabular-nums text-text-primary">
                    {formatDia(t.data)}
                  </time>
                ) : (
                  <span className="text-[12px] text-text-tertiary">Sense data concreta</span>
                )}
                {dies != null && <span className={`text-[12px] ${chip}`}>{estat === "passat" ? `vençut ${textDies(dies)}` : textDies(dies)}</span>}
              </div>
              <p className={`text-[13px] leading-relaxed mt-2 ${estat === "passat" ? "text-text-secondary" : "text-text-primary"}`}>{t.descripcio}</p>
            </li>
          );
        })}
      </ol>
    </Seccio>
  );
}

export function ImpacteDecret({ a }: { a: AnalisiDecretIA }) {
  const n = a.fets.length;
  return (
    <Seccio id={SECCIONS.impacte} titol="Fets i impacte" icon={<Users size={14} />} n={n || undefined}>
      <div className="space-y-14">
        {a.impacteCiutada && <p className="text-[13px] text-text-primary leading-relaxed">{a.impacteCiutada}</p>}
        {a.afectats.length > 0 && (
          <div>
            <p className={`${ETIQUETA_CLS} mb-6`}>Afectats</p>
            <ul className="flex flex-wrap gap-6">
              {a.afectats.map((x) => (
                <li key={x} className="text-[12px] px-8 py-[3px] rounded-pill border border-border bg-background text-text-secondary first-letter:uppercase">
                  {x}
                </li>
              ))}
            </ul>
          </div>
        )}
        {a.ubicacions.length > 0 && (
          <div>
            <p className={`${ETIQUETA_CLS} mb-6`}>Ubicacions</p>
            <ul className="flex flex-wrap gap-6">
              {a.ubicacions.map((x) => (
                <li key={x} className="inline-flex items-center gap-4 text-[12px] px-8 py-[3px] rounded-pill border border-border bg-surface text-text-primary">
                  <MapPin size={11} className="text-text-tertiary shrink-0" aria-hidden />
                  {x}
                </li>
              ))}
            </ul>
          </div>
        )}
        {n > 0 && (
          <div>
            <p className={`${ETIQUETA_CLS} mb-6 flex items-center gap-6`}>
              <Siren size={11} aria-hidden /> Fets descrits
            </p>
            <ul className="divide-y divide-border border-y border-border">
              {a.fets.map((f, i) => (
                <li key={i} className="py-8 flex flex-col sm:flex-row sm:items-baseline gap-4 sm:gap-10">
                  <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill border border-border bg-background w-fit first-letter:uppercase shrink-0">{f.tipus}</span>
                  <span className="flex-1 min-w-0 text-[13px] text-text-secondary leading-relaxed">{f.descripcio}</span>
                  {(f.ubicacio || f.data) && (
                    <span className="text-[11px] text-text-tertiary sm:text-right sm:max-w-[40%]">
                      {f.ubicacio}
                      {f.ubicacio && f.data ? " · " : ""}
                      {f.data ? formatDia(f.data) : ""}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Seccio>
  );
}

export function BaseLegalDecret({ baseLegal, connexions }: { baseLegal: string[]; connexions: string[] }) {
  return (
    <Seccio id={SECCIONS.legal} titol="Base legal i connexions" icon={<BookOpen size={14} />}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-14">
        {baseLegal.length > 0 && (
          <div className="min-w-0">
            <p className={`${ETIQUETA_CLS} mb-6`}>Normes invocades</p>
            <ul className="space-y-4 text-[13px] text-text-primary leading-relaxed">
              {baseLegal.map((x, i) => (
                <li key={i} className="flex gap-8">
                  <span className="text-text-tertiary" aria-hidden>§</span>
                  <span className="min-w-0 break-words">{x}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {connexions.length > 0 && (
          <div className="min-w-0">
            <p className={`${ETIQUETA_CLS} mb-6`}>Expedients i decrets esmentats</p>
            <ul className="space-y-4 text-[13px] text-text-secondary leading-relaxed">
              {connexions.map((x, i) => (
                <li key={i} className="flex gap-8">
                  <span className="text-text-tertiary" aria-hidden>→</span>
                  <span className="min-w-0 break-words">{x}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Seccio>
  );
}
