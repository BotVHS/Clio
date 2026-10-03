"use client";

/**
 * Pestanya «Resum»: què hi ha de nou des de la versió anterior, indicadors
 * (IA i Clio) amb la variació i l'evolució, alertes, novetats i les sèries
 * per ple en petits múltiples.
 */

import { useMemo } from "react";
import { AlertTriangle, ArrowRight, Sparkles } from "lucide-react";
import type { DiffKpi, MultiResponse } from "@/lib/municipi-plens-ia";
import { PleRef, dataCurta, etiquetaCls, titolPle, useRefs } from "../comu";
import { colorDeGrup, grupPerClau } from "../../regidors-ui";
import { Bloc, Buit, DeltaChip, Sparkline, TileKpi } from "./grafics";
import { AlertaItem, NovetatItem } from "./targetes";
import { PRIORITAT_ORDRE, valorAmbUnitat } from "./etiquetes";

/** Indicadors de Clio que es mostren al resum (si hi són) */
const CLIO_DESTACATS = ["compromisos.compliment", "compromisos.vencuts", "votacions.unanimitat", "govern.coincidenciaOposicio", "oposicio.exit", "dades.fontActa"];

export function TabResum({ d, onTab }: { d: MultiResponse; onTab: (t: string) => void }) {
  const a = d.vigent!;
  const refs = useRefs();
  const diffPer = useMemo(() => new Map((d.diff?.kpis ?? []).map((k) => [k.clau, k])), [d.diff]);
  const serie = (clau: string) => (d.evolucioKpis[clau] ?? []).map((p) => p.valor);
  const etiquetes = (clau: string) => (d.evolucioKpis[clau] ?? []).map((p) => (p.propostaId === "ara" ? "Ara" : dataCurta(p.acceptadaAt)));

  const clio = d.esVigent ? d.calcul : d.calculVersio ?? d.calcul;
  const clioDestacats = useMemo(() => {
    const per = new Map(clio.kpis.map((k) => [k.clau, k]));
    const out = CLIO_DESTACATS.map((c) => per.get(c)).filter((k): k is NonNullable<typeof k> => !!k);
    if (d.grupPropiId) {
      for (const c of [`grup.${d.grupPropiId}.exit`, `grup.${d.grupPropiId}.cohesio`, `grup.${d.grupPropiId}.preguntes`]) {
        const k = per.get(c);
        if (k) out.unshift(k);
      }
    }
    return out.slice(0, 8);
  }, [clio, d.grupPropiId]);

  const alertes = useMemo(() => [...a.alertes].sort((x, y) => PRIORITAT_ORDRE[x.nivell] - PRIORITAT_ORDRE[y.nivell]), [a.alertes]);
  const canvisDestacats = useMemo(
    () => (d.diff?.kpis ?? []).filter((k) => k.delta != null && Math.abs(k.delta) > 0).sort((x, y) => Math.abs(relatiu(y)) - Math.abs(relatiu(x))).slice(0, 6),
    [d.diff],
  );

  return (
    <div className="space-y-12">
      {d.diff && (d.diff.anteriorPropostaId || a.novetats.length > 0) && (
        <section aria-labelledby="tv-nou-t" className="rounded-card border border-violet-200 bg-violet-50/50 px-14 py-12 space-y-10">
          <h3 id="tv-nou-t" className="flex items-center gap-6 text-[13px] font-semibold text-violet-900">
            <Sparkles size={14} aria-hidden />
            {d.diff.anteriorAcceptadaAt ? `Què hi ha de nou des del ${dataCurta(d.diff.anteriorAcceptadaAt)}` : "Què hi ha en aquesta primera versió"}
          </h3>
          <div className="flex flex-wrap gap-6 text-[12px] text-violet-950">
            <span className="inline-flex items-center h-[24px] px-8 rounded-pill bg-white/80 border border-violet-200 tabular-nums">{d.diff.plensNous.length === 1 ? "1 ple nou" : `${d.diff.plensNous.length} plens nous`}</span>
            {d.diff.verificacionsAplicades > 0 && (
              <button type="button" onClick={() => onTab("compromisos")} className="inline-flex items-center h-[24px] px-8 rounded-pill bg-white/80 border border-violet-200 tabular-nums hover:border-violet-400">
                {d.diff.verificacionsAplicades === 1 ? "1 compromís verificat" : `${d.diff.verificacionsAplicades} compromisos verificats`}
              </button>
            )}
            {a.verificacions.length > 0 && (
              <button type="button" onClick={() => onTab("fets")} className="inline-flex items-center h-[24px] px-8 rounded-pill bg-white/80 border border-violet-200 tabular-nums hover:border-violet-400">
                {a.verificacions.length === 1 ? "1 afirmació verificada" : `${a.verificacions.length} afirmacions verificades`}
              </button>
            )}
          </div>
          {d.diff.plensNous.length > 0 && (
            <ul className="flex flex-wrap gap-4" aria-label="Plens nous">
              {d.diff.plensNous.slice(0, 8).map((p) => (
                <li key={p}>
                  <PleRef id={p} />
                </li>
              ))}
              {d.diff.plensNous.length > 8 && <li className="text-[11px] text-violet-900 self-center">+{d.diff.plensNous.length - 8}</li>}
            </ul>
          )}
          {canvisDestacats.length > 0 && (
            <div>
              <p className={etiquetaCls}>Indicadors que més canvien</p>
              <ul className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-x-14 gap-y-4">
                {canvisDestacats.map((k) => (
                  <li key={k.clau} className="flex items-center gap-6 text-[12px] min-w-0">
                    <span className="truncate flex-1 text-text-primary" title={k.titol}>
                      {k.titol}
                    </span>
                    <span className="tabular-nums text-text-tertiary whitespace-nowrap">
                      {valorAmbUnitat(k.abans, k.unitat)} <ArrowRight size={10} className="inline" aria-label="a" /> {valorAmbUnitat(k.ara, k.unitat)}
                    </span>
                    <DeltaChip delta={k.delta} sentitBo={k.sentitBo} unitat={k.unitat} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {a.novetats.length > 0 && (
            <ul className="bg-surface rounded-small border border-violet-100 px-10">
              {a.novetats.map((n, i) => (
                <NovetatItem key={i} n={n} />
              ))}
            </ul>
          )}
        </section>
      )}

      {a.kpis.length > 0 && (
        <section aria-label="Indicadors de la IA">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-8">
            {a.kpis.map((k) => {
              const df = diffPer.get(k.clau);
              const g = k.grupId ? grupPerClau(k.grupId, refs.index) : null;
              return (
                <TileKpi
                  key={k.clau}
                  titol={k.titol}
                  valor={k.valor}
                  unitat={k.unitat}
                  delta={d.diff?.anteriorPropostaId ? (df?.delta ?? null) : undefined}
                  sentitBo={k.sentitBo}
                  serie={serie(k.clau)}
                  etiquetesSerie={etiquetes(k.clau)}
                  nota={k.nota}
                  origen="IA"
                  color={g ? colorDeGrup(g) : undefined}
                />
              );
            })}
          </div>
        </section>
      )}

      {clioDestacats.length > 0 && (
        <section aria-label="Indicadors calculats per Clio">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-8">
            {clioDestacats.map((k) => {
              const df: DiffKpi | undefined = diffPer.get(`clio:${k.clau}`);
              return (
                <TileKpi
                  key={k.clau}
                  titol={k.titol}
                  valor={k.valor}
                  unitat={k.unitat}
                  delta={d.diff?.anteriorPropostaId ? (df?.delta ?? null) : undefined}
                  sentitBo={k.sentitBo}
                  serie={serie(`clio:${k.clau}`)}
                  etiquetesSerie={etiquetes(`clio:${k.clau}`)}
                  origen="CLIO"
                />
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-12 items-start">
        <Bloc titol="Resum">
          <p className="text-[13px] leading-relaxed text-text-primary whitespace-pre-line break-words max-w-[75ch]">{a.resum}</p>
          {a.limitacions.length > 0 && (
            <div role="note" className="mt-10 rounded-small border border-amber-200 bg-amber-50 px-10 py-8">
              <p className="flex items-center gap-6 text-[12px] font-semibold text-amber-800">
                <AlertTriangle size={13} aria-hidden /> Limitacions
              </p>
              <ul className="mt-4 space-y-2 list-disc pl-18 text-[12px] text-amber-900 leading-relaxed">
                {a.limitacions.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          )}
        </Bloc>
        <Bloc titol="Alertes" subtitol={alertes.length ? undefined : "La IA no ha detectat cap alerta en aquesta versió."}>
          {alertes.length ? (
            <ul className="space-y-6">
              {alertes.map((x, i) => (
                <AlertaItem key={i} a={x} />
              ))}
            </ul>
          ) : (
            <Buit text="Sense alertes." />
          )}
        </Bloc>
      </div>

      {a.indicadors.length > 0 && (
        <Bloc titol="Indicadors per ple" subtitol="Sèries de la IA (es van ampliant amb cada versió). Passa per sobre dels punts per veure el ple.">
          <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-10">
            {a.indicadors.map((ind) => {
              const g = ind.grupId ? grupPerClau(ind.grupId, refs.index) : null;
              const darrer = ind.serie[ind.serie.length - 1];
              return (
                <li key={ind.clau} className="rounded-small border border-border px-10 py-8 min-w-0">
                  <div className="flex items-baseline gap-6">
                    <p className="flex-1 min-w-0 text-[12px] font-medium text-text-primary truncate" title={ind.titol}>
                      {g && <span className="inline-block w-[8px] h-[8px] rounded-[2px] mr-5 align-middle" style={{ backgroundColor: colorDeGrup(g) }} aria-hidden />}
                      {ind.titol}
                    </p>
                    {darrer && <span className="text-[13px] font-bold tabular-nums">{valorAmbUnitat(darrer.valor, ind.unitat)}</span>}
                  </div>
                  {ind.serie.length >= 2 ? (
                    <Sparkline
                      valors={ind.serie.map((s) => s.valor)}
                      etiquetes={ind.serie.map((s) => `${titolPle(refs.plens?.get(s.pleId))}${s.nota ? ` — ${s.nota}` : ""}`)}
                      label={ind.titol}
                      color={g ? colorDeGrup(g) : undefined}
                      alt={40}
                      className="mt-6"
                    />
                  ) : (
                    <p className="mt-4 text-[11px] text-text-tertiary">Un sol punt: l&apos;evolució apareixerà amb el pròxim ple.</p>
                  )}
                  <p className="mt-2 text-[10px] text-text-tertiary tabular-nums">{ind.serie.length} plens</p>
                </li>
              );
            })}
          </ul>
        </Bloc>
      )}
    </div>
  );
}

function relatiu(k: DiffKpi): number {
  if (k.delta == null) return 0;
  const base = Math.abs(k.abans ?? 0) || 1;
  return k.delta / base;
}
