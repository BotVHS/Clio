"use client";

/**
 * Pestanya «Votacions»: coincidència de vot entre grups per finestres de temps
 * (trimestres, amb un selector), govern vs oposició, canvis de vot, aliances i
 * propostes rebutjades que s'aproven després.
 */

import { useId, useMemo, useState } from "react";
import type { MultiResponse } from "@/lib/municipi-plens-ia";
import type { ParellaVot } from "@/lib/municipi-plens-multi-calc";
import { GrupRef, nomGrup, useRefs } from "../comu";
import { colorDeGrup, grupPerClau } from "../../regidors-ui";
import { Bloc, Buit, EscalaCalor, fonsCalor, textCalor } from "./grafics";
import { AliancaItem, CanviVotItem, PropostaRecuperadaItem } from "./targetes";
import { pctText } from "./etiquetes";

export function TabVotacions({ d }: { d: MultiResponse }) {
  const a = d.vigent!;
  const c = d.esVigent ? d.calcul : d.calculVersio ?? d.calcul;
  const sliderId = useId();
  const finestres = c.matriuVotFinestres.finestres;
  // 0 = tot el període; 1..n = cada finestra
  const [f, setF] = useState(0);
  const parelles: ParellaVot[] = f === 0 ? c.matriuVotFinestres.global : finestres[f - 1]?.parelles ?? [];
  const etiquetaF = f === 0 ? "Tot el període" : `${finestres[f - 1]?.label} · ${finestres[f - 1]?.votacions ?? 0} votacions`;

  const v1 = a.coincidenciesVotV1;
  const gvo = c.governVsOposicio;
  const maxVot = Math.max(1, ...gvo.perFinestra.map((x) => x.votacions));

  return (
    <div className="space-y-12">
      <Bloc titol="Coincidència de vot entre grups" subtitol="% de votacions en què dues formacions voten igual (quan totes dues voten). Calculat per Clio.">
        {c.matriuVotFinestres.grupIds.length >= 2 ? (
          <div className="space-y-10">
            {finestres.length > 1 && (
              <div className="flex flex-wrap items-center gap-10">
                <label htmlFor={sliderId} className="text-[12px] font-medium text-text-secondary">
                  Període
                </label>
                <input
                  id={sliderId}
                  type="range"
                  min={0}
                  max={finestres.length}
                  step={1}
                  value={f}
                  onChange={(e) => setF(Number(e.target.value))}
                  aria-valuetext={etiquetaF}
                  className="flex-1 min-w-[160px] max-w-[360px] accent-[#0f4c81]"
                />
                <span className="text-[12px] font-semibold tabular-nums text-text-primary" aria-live="polite">
                  {etiquetaF}
                </span>
              </div>
            )}
            <MatriuParelles grupIds={c.matriuVotFinestres.grupIds} parelles={parelles} />
            <EscalaCalor min="0 %" max="100 % de coincidència" />
          </div>
        ) : v1.length ? (
          <MatriuParelles grupIds={Array.from(new Set(v1.flatMap((x) => [x.grupA, x.grupB])))} parelles={v1.map((x) => ({ a: x.grupA, b: x.grupB, si: Math.round((x.percent * x.n) / 100), n: x.n, pct: x.percent }))} />
        ) : (
          <Buit text="Les anàlisis encara no tenen votacions per grup." />
        )}
      </Bloc>

      <Bloc titol="Govern i oposició" subtitol="Majories ponderades per escons de cada bloc.">
        {gvo.votacions ? (
          <div className="space-y-12">
            <dl className="grid grid-cols-2 md:grid-cols-4 gap-8">
              <Xifra label="Votacions" valor={String(gvo.votacions)} />
              <Xifra label="Per unanimitat" valor={pctText(gvo.pctUnanimitat)} />
              <Xifra label="Govern i oposició voten igual" valor={pctText(gvo.pctCoincidencia)} />
              <Xifra label="Aprovades amb l'oposició en contra" valor={String(gvo.aprovadesContraOposicio)} />
              <Xifra label="Propostes del govern aprovades" valor={`${gvo.propostesGovern.aprovades}/${gvo.propostesGovern.presentades}`} />
              <Xifra label="Propostes de l'oposició aprovades" valor={`${gvo.propostesOposicio.aprovades}/${gvo.propostesOposicio.presentades} · ${pctText(gvo.propostesOposicio.pct)}`} />
            </dl>
            {gvo.perFinestra.length > 1 && (
              <figure>
                <figcaption className="text-[11px] text-text-tertiary mb-6">Per trimestre: % en què govern i oposició voten igual (alçada de la barra = nombre de votacions)</figcaption>
                <ol className="flex items-end gap-6 h-[120px] overflow-x-auto pb-2" aria-label="Coincidència govern-oposició per trimestre">
                  {gvo.perFinestra.map((x) => (
                    <li key={x.clau} className="flex flex-col items-center gap-3 min-w-[44px] h-full justify-end" title={`${x.label}: ${x.votacions} votacions, ${pctText(x.pctCoincidencia)} coincidència`}>
                      <span className="text-[10px] font-semibold tabular-nums text-text-primary">{pctText(x.pctCoincidencia)}</span>
                      <span className="w-[24px] rounded-t-[4px] bg-slate-100 relative overflow-hidden" style={{ height: `${Math.max(8, (x.votacions / maxVot) * 80)}px` }}>
                        <span className="absolute bottom-0 left-0 right-0 bg-brand" style={{ height: `${x.pctCoincidencia ?? 0}%` }} />
                      </span>
                      <span className="text-[10px] text-text-tertiary whitespace-nowrap">{x.label}</span>
                    </li>
                  ))}
                </ol>
              </figure>
            )}
          </div>
        ) : (
          <Buit text="Marca quins grups són de govern (Grups municipals) i analitza votacions per veure-ho." />
        )}
      </Bloc>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-12 items-start">
        <Bloc titol="Canvis de vot" subtitol="Un grup que vota diferent en el mateix tema.">
          {a.canvisVot.length ? (
            <ul className="space-y-8">
              {a.canvisVot.map((x, i) => (
                <li key={i}>
                  <CanviVotItem c={x} />
                </li>
              ))}
            </ul>
          ) : (
            <Buit text="Sense canvis de vot detectats." />
          )}
        </Bloc>
        <Bloc titol="Aliances">
          {a.aliances.length ? (
            <ul className="space-y-8">
              {[...a.aliances].sort((x, y) => y.forca - x.forca).map((x, i) => (
                <AliancaItem key={i} a={x} />
              ))}
            </ul>
          ) : (
            <Buit text="Sense aliances descrites." />
          )}
        </Bloc>
      </div>

      {a.propostesRecuperades.length > 0 && (
        <Bloc titol="Propostes rebutjades i aprovades després">
          <ul className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {a.propostesRecuperades.map((p, i) => (
              <li key={i}>
                <PropostaRecuperadaItem p={p} />
              </li>
            ))}
          </ul>
        </Bloc>
      )}
    </div>
  );
}

function MatriuParelles({ grupIds, parelles }: { grupIds: string[]; parelles: ParellaVot[] }) {
  const refs = useRefs();
  const cel = useMemo(() => {
    const m = new Map<string, ParellaVot>();
    for (const p of parelles) {
      m.set(`${p.a}|${p.b}`, p);
      m.set(`${p.b}|${p.a}`, p);
    }
    return m;
  }, [parelles]);
  return (
    <div className="overflow-x-auto -mx-14 px-14">
      <table className="border-separate border-spacing-[3px] text-[11px]">
        <caption className="sr-only">Percentatge de votacions en què cada parella de grups vota igual</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 bg-surface z-10" />
            {grupIds.map((g) => (
              <th key={g} scope="col" className="px-4 pb-4 font-semibold text-text-secondary align-bottom">
                <span className="inline-flex flex-col items-center gap-3 min-w-[44px]">
                  <span className="w-[10px] h-[10px] rounded-[3px]" style={{ backgroundColor: colorDeGrup(grupPerClau(g, refs.index)) }} aria-hidden />
                  <span className="max-w-[72px] truncate">{nomGrup(refs, g)}</span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grupIds.map((fila) => (
            <tr key={fila}>
              <th scope="row" className="sticky left-0 bg-surface z-10 pr-8 text-left font-semibold text-text-secondary whitespace-nowrap">
                <GrupRef id={fila} />
              </th>
              {grupIds.map((col) => {
                if (fila === col) return <td key={col} className="w-[48px] h-[40px] rounded-[6px] bg-slate-50 text-center text-text-tertiary" aria-label="Mateix grup">—</td>;
                const p = cel.get(`${fila}|${col}`);
                if (!p || p.pct == null)
                  return (
                    <td key={col} className="w-[48px] h-[40px] rounded-[6px] border border-dashed border-border text-center text-text-tertiary" aria-label="Sense dades">
                      ·
                    </td>
                  );
                const t = p.pct / 100;
                return (
                  <td
                    key={col}
                    className="w-[48px] h-[40px] rounded-[6px] text-center font-semibold tabular-nums"
                    style={{ backgroundColor: fonsCalor(t), color: textCalor(t) }}
                    title={`${nomGrup(refs, fila)} i ${nomGrup(refs, col)}: ${Math.round(p.pct)} % de ${p.n} votacions`}
                  >
                    {Math.round(p.pct)}
                    <span className="sr-only"> % ({p.n} votacions)</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Xifra({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="rounded-small bg-background px-10 py-8 min-w-0">
      <dt className="text-[11px] text-text-secondary leading-snug">{label}</dt>
      <dd className="mt-2 text-[16px] font-bold tabular-nums text-text-primary">{valor}</dd>
    </div>
  );
}
