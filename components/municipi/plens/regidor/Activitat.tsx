"use client";

/**
 * Pestanya «Activitat»: temps de paraula per ple, detall per ple, temes,
 * paraules clau i cronologia de tota l'activitat.
 */

import { useState } from "react";
import { AlertCircle, ArrowRightLeft, CalendarDays, Gavel, LogIn, LogOut } from "lucide-react";
import type { FitxaEsdeveniment, FitxaRegidor } from "@/lib/municipi-regidor-fitxa";
import {
  Bloc, Buit, ColumnesPle, Kpi, MomentLink, Origen, PALETA, colorGrup, dataCurta, durada, etiquetaPle, fmtNum, fmtPct, grupDe, plural, useFitxaRefs,
} from "./comu";

export function GraficTempsPerPle({ f, alt = 96 }: { f: FitxaRegidor; alt?: number }) {
  const refs = useFitxaRefs();
  const punts = f.serie
    .filter((s) => s.enMandat || s.segons > 0)
    .map((s) => ({
      pleId: s.pleId,
      valor: s.segons,
      inici: s.primerTorn,
      atenuat: !s.enMandat,
      color: colorGrup(grupDe(refs, s.grupId)),
      etiqueta: `${etiquetaPle(refs.plens.get(s.pleId))}: ${s.segons > 0 ? durada(s.segons) : "sense intervencions"}${s.posicio ? ` (${s.posicio}a de ${s.parlants})` : ""}`,
    }));
  if (!punts.length) return <Buit text="Encara no hi ha cap ple transcrit dins del seu mandat." />;
  const primer = refs.plens.get(punts[0].pleId);
  const darrer = refs.plens.get(punts[punts.length - 1].pleId);
  return (
    <div>
      <ColumnesPle punts={punts} alt={alt} label={`Temps de paraula a cada ple (${punts.length} plens). Cada columna obre el ple al seu primer torn.`} />
      <div className="mt-4 flex justify-between text-[10px] text-text-tertiary tabular-nums" aria-hidden>
        <span>{etiquetaPle(primer, true)}</span>
        <span>{etiquetaPle(darrer, true)}</span>
      </div>
    </div>
  );
}

const ICONA_ESDEVENIMENT: Record<FitxaEsdeveniment["tipus"], typeof Gavel> = {
  ALTA: LogIn,
  RELLEU: LogIn,
  BAIXA: LogOut,
  CANVI_GRUP: ArrowRightLeft,
  PLE: Gavel,
};

export function Cronologia({ items, max = 12 }: { items: FitxaEsdeveniment[]; max?: number }) {
  const refs = useFitxaRefs();
  const [tots, setTots] = useState(false);
  // Més recent primer
  const ordenats = [...items].reverse();
  const visibles = tots ? ordenats : ordenats.slice(0, max);
  if (!items.length) return <Buit text="Sense activitat registrada." />;
  return (
    <>
      <ol className="relative space-y-12 before:absolute before:left-[11px] before:top-4 before:bottom-4 before:w-[2px] before:bg-border">
        {visibles.map((e, i) => {
          const Icon = ICONA_ESDEVENIMENT[e.tipus];
          const consistori = e.tipus !== "PLE";
          return (
            <li key={`${e.pleId ?? e.tipus}-${i}`} className="relative pl-32">
              <span
                className={`absolute left-0 top-0 w-[24px] h-[24px] rounded-full flex items-center justify-center ring-4 ring-surface ${
                  consistori ? "bg-brand text-white" : e.destacat ? "bg-amber-100 text-amber-800" : "bg-background border border-border text-text-tertiary"
                }`}
                aria-hidden
              >
                <Icon size={12} />
              </span>
              <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
                <span className="text-[11px] font-semibold tabular-nums text-text-tertiary">{e.data ? dataCurta(e.data) : "Sense data"}</span>
                <span className={`text-[13px] font-semibold ${consistori ? "text-brand" : "text-text-primary"}`}>{e.tipus === "PLE" ? refs.plens.get(e.pleId ?? "")?.titol || e.titol : e.titol}</span>
                {e.destacat && e.tipus === "PLE" && (
                  <span className="inline-flex items-center gap-3 text-[10px] font-semibold text-amber-800">
                    <AlertCircle size={11} aria-hidden /> A revisar
                  </span>
                )}
              </div>
              {(e.fets.length > 0 || e.pleId) && (
                <div className="mt-4 flex flex-wrap items-center gap-6">
                  {e.fets.map((x) => (
                    <span key={x} className="inline-flex items-center h-[22px] px-6 rounded-[6px] bg-background border border-border text-[11px] text-text-secondary">
                      {x}
                    </span>
                  ))}
                  {e.pleId && <MomentLink pleId={e.pleId} inici={e.inici} />}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {items.length > max && (
        <button type="button" onClick={() => setTots((v) => !v)} aria-expanded={tots} className="w-full mt-10 h-[32px] rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background">
          {tots ? "Mostra'n menys" : `Mostra-ho tot (${items.length})`}
        </button>
      )}
    </>
  );
}

export function TemesBarres({ f, max = 10 }: { f: FitxaRegidor; max?: number }) {
  const temes = f.temes.slice(0, max);
  if (!temes.length) return <Buit text="Cal que els plens tinguin l'anàlisi IA acceptada (amb els temes i els seus minuts) per repartir el temps per tema." />;
  const top = temes[0].segons || 1;
  const total = f.temes.reduce((a, t) => a + t.segons, 0) || 1;
  return (
    <ul className="space-y-8">
      {temes.map((t, i) => (
        <li key={t.tema} className="min-w-0">
          <div className="flex items-baseline justify-between gap-8 text-[12px]">
            <span className="text-text-primary truncate" title={t.tema}>{t.tema}</span>
            <span className="shrink-0 tabular-nums text-text-secondary">
              <span className="font-semibold text-text-primary">{durada(t.segons)}</span> · {fmtPct((t.segons / total) * 100)} · {plural(t.plens, "ple", "plens")}
            </span>
          </div>
          <div className="mt-3 h-[6px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
            <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (t.segons / top) * 100)}%`, backgroundColor: PALETA[i % PALETA.length] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SeccioActivitat({ f }: { f: FitxaRegidor }) {
  const refs = useFitxaRefs();
  const a = f.activitat;
  const [totsPlens, setTotsPlens] = useState(false);
  const files = f.serie.filter((s) => s.enMandat || s.segons > 0).reverse();
  const visibles = totsPlens ? files : files.slice(0, 10);
  const maxN = Math.max(1, ...f.paraulesClau.map((p) => p.n));

  return (
    <div className="space-y-12">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
        <Kpi label="Intervencions (≥ 20 s)" valor={fmtNum(a.intervencions)} detall={`${fmtNum(a.interjeccions)} interjeccions · ${fmtNum(a.torns)} torns`} />
        <Kpi label="Durada mitjana del torn" valor={durada(a.mitjanaTorn)} detall={a.tornMesLlarg ? `Màxim: ${durada(a.tornMesLlarg.durada)}` : undefined} />
        <Kpi label="Ritme" valor={a.ritme == null ? "—" : `${fmtNum(a.ritme)} p/min`} detall={`${fmtNum(a.paraules)} paraules en total`} />
        <Kpi label="Temps per ple" valor={durada(a.segonsPerPle)} detall={`Mitjana del consistori: ${durada(a.mitjanaConsistoriPerPle)}`} />
      </div>

      <Bloc
        titol="Temps de paraula per ple"
        subtitol="Color del grup que tenia aquell dia; ratllat = fora del seu mandat. Toca una columna per obrir el vídeo al seu primer torn."
        accions={<Origen tipus="CLIO" />}
      >
        <GraficTempsPerPle f={f} />
        {a.tornMesLlarg && (
          <p className="mt-10 flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
            Torn més llarg: <span className="font-semibold text-text-primary">{durada(a.tornMesLlarg.durada)}</span>
            <MomentLink pleId={a.tornMesLlarg.pleId} inici={a.tornMesLlarg.inici} ambPle />
          </p>
        )}
      </Bloc>

      <Bloc titol="Detall per ple" accions={<Origen tipus="CLIO" />}>
        {!files.length ? (
          <Buit text="Sense plens dins del seu mandat." />
        ) : (
          <>
            {/* Taula a escriptori, targetes a mòbil */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[11px] text-text-tertiary border-b border-border">
                    <th scope="col" className="py-6 pr-8 font-semibold">Ple</th>
                    <th scope="col" className="py-6 px-8 font-semibold text-right">Temps</th>
                    <th scope="col" className="py-6 px-8 font-semibold text-right">% del ple</th>
                    <th scope="col" className="py-6 px-8 font-semibold text-right">Posició</th>
                    <th scope="col" className="py-6 px-8 font-semibold text-right">Torns</th>
                    <th scope="col" className="py-6 pl-8 font-semibold text-right"><span className="sr-only">Vídeo</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((s) => (
                    <tr key={s.pleId} className={`border-b border-border last:border-0 ${s.enMandat ? "" : "text-text-tertiary"}`}>
                      <td className="py-6 pr-8 min-w-0">
                        <span className="block truncate max-w-[340px]" title={etiquetaPle(refs.plens.get(s.pleId))}>{etiquetaPle(refs.plens.get(s.pleId))}</span>
                        {!s.enMandat && <span className="text-[10px]">Fora del seu mandat</span>}
                      </td>
                      <td className="py-6 px-8 text-right tabular-nums font-semibold">{s.segons ? durada(s.segons) : "—"}</td>
                      <td className="py-6 px-8 text-right tabular-nums">{s.segons ? fmtPct(s.pctPle, 1) : "—"}</td>
                      <td className="py-6 px-8 text-right tabular-nums">{s.posicio ? `${s.posicio}a / ${s.parlants}` : "—"}</td>
                      <td className="py-6 px-8 text-right tabular-nums">{s.torns || "—"}</td>
                      <td className="py-6 pl-8 text-right">{s.primerTorn != null && <MomentLink pleId={s.pleId} inici={s.primerTorn} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="sm:hidden divide-y divide-border">
              {visibles.map((s) => (
                <li key={s.pleId} className="py-8 flex items-center gap-8">
                  <div className="flex-1 min-w-0">
                    <p className={`text-[12px] truncate ${s.enMandat ? "text-text-primary" : "text-text-tertiary"}`}>{etiquetaPle(refs.plens.get(s.pleId))}</p>
                    <p className="text-[11px] text-text-tertiary tabular-nums">
                      {s.segons ? `${durada(s.segons)} · ${fmtPct(s.pctPle, 1)}${s.posicio ? ` · ${s.posicio}a de ${s.parlants}` : ""}` : "Sense intervencions"}
                    </p>
                  </div>
                  {s.primerTorn != null && <MomentLink pleId={s.pleId} inici={s.primerTorn} />}
                </li>
              ))}
            </ul>
            {files.length > 10 && (
              <button type="button" onClick={() => setTotsPlens((v) => !v)} aria-expanded={totsPlens} className="w-full mt-8 h-[32px] rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background">
                {totsPlens ? "Mostra'n menys" : `Mostra'ls tots (${files.length})`}
              </button>
            )}
          </>
        )}
      </Bloc>

      <div className="grid gap-12 lg:grid-cols-2">
        <Bloc titol="Temps per tema" subtitol="Solapament dels seus torns amb els temes de l'anàlisi de cada ple." accions={<Origen tipus="CLIO" />}>
          <TemesBarres f={f} max={12} />
        </Bloc>
        <Bloc titol="Paraules clau" subtitol="Termes que fa servir proporcionalment més que la resta del consistori." accions={<Origen tipus="CLIO" />}>
          {f.paraulesClau.length ? (
            <ul className="flex flex-wrap gap-6" aria-label="Paraules clau, de més a menys característiques">
              {f.paraulesClau.map((p) => (
                <li
                  key={p.terme}
                  className="inline-flex items-baseline gap-4 px-8 py-3 rounded-[6px] bg-brand-light/60 text-brand"
                  style={{ fontSize: 11 + Math.round((p.n / maxN) * 5) }}
                  title={`${p.n} vegades`}
                >
                  {p.terme}
                  <span className="text-[10px] tabular-nums text-text-tertiary">{p.n}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Buit text="Encara no hi ha prou text transcrit seu per extreure'n paraules clau." />
          )}
        </Bloc>
      </div>

      <Bloc titol="Cronologia" subtitol="Alta, canvis de grup, plens (amb el que hi va fer) i baixa. Més recent primer." accions={<CalendarDays size={14} className="text-text-tertiary" aria-hidden />}>
        <Cronologia items={f.cronologia} max={15} />
      </Bloc>
      <p className="text-[11px] text-text-tertiary">Tots els temps es calculen a partir dels torns atribuïts a la transcripció de cada ple.</p>
    </div>
  );
}
