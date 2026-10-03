"use client";

/**
 * Pestanya «Grups i regidors»: fitxes calculades per Clio (taules ordenables),
 * cohesió de vot amb els dissidents, rendiment de les preguntes i qui
 * interpel·la qui.
 */

import { useMemo, useState } from "react";
import type { MultiResponse } from "@/lib/municipi-plens-ia";
import type { ScoreGrup, ScoreRegidor } from "@/lib/municipi-plens-multi-calc";
import { GrupRef, RegidorRef, TempsLink, durada, nomGrup, useRefs } from "../comu";
import { colorDeGrup, grupPerClau } from "../../regidors-ui";
import { BarraApilada, BarraValor, Bloc, Buit, EscalaCalor, Llegenda, TaulaOrdenable, fonsCalor, textCalor, type Columna } from "./grafics";
import { num, pctText } from "./etiquetes";

const COLOR_VOT = { FAVOR: "#059669", CONTRA: "#dc2626", ABSTENCIO: "#d97706", ABSENT: "#94a3b8", DIVIDIT: "#6366f1" } as const;
const LABEL_VOT = { FAVOR: "A favor", CONTRA: "En contra", ABSTENCIO: "Abstenció", ABSENT: "Absent", DIVIDIT: "Dividit" } as const;

export function TabGrups({ d }: { d: MultiResponse }) {
  const c = d.esVigent ? d.calcul : d.calculVersio ?? d.calcul;
  const refs = useRefs();
  const [totsRegidors, setTotsRegidors] = useState(false);

  const colsGrups: Columna<ScoreGrup>[] = [
    { id: "grup", label: "Grup", valor: (g) => g.nom, render: (g) => <GrupRef id={g.grupId} /> },
    { id: "escons", label: "Escons", valor: (g) => g.escons, alinea: "right" },
    { id: "propostes", label: "Propostes", valor: (g) => g.propostes, alinea: "right", ajuda: "Punts de l'ordre del dia que proposa" },
    { id: "exit", label: "% èxit", valor: (g) => g.pctExit, render: (g) => pctText(g.pctExit), alinea: "right", ajuda: "Aprovades / (aprovades + rebutjades)" },
    {
      id: "vots",
      label: "Vots",
      valor: (g) => g.vots.FAVOR,
      render: (g) => (
        <div className="min-w-[110px]">
          <BarraApilada
            alt={8}
            label={`Vots de ${g.nom}`}
            segments={(Object.keys(COLOR_VOT) as Array<keyof typeof COLOR_VOT>).map((k) => ({ clau: k, label: LABEL_VOT[k], valor: g.vots[k], color: COLOR_VOT[k] }))}
          />
        </div>
      ),
    },
    { id: "sintonia", label: "Sintonia govern", valor: (g) => g.sintoniaGovern, render: (g) => pctText(g.sintoniaGovern), alinea: "right", ajuda: "% de votacions en què vota com la majoria del govern" },
    ...(c.grupPropiId || c.regidorsPropisIds?.length
      ? [{ id: "propi", label: "Coincideix amb nosaltres", valor: (g: ScoreGrup) => g.coincidenciaPropi, render: (g: ScoreGrup) => (g.propi ? "—" : pctText(g.coincidenciaPropi)), alinea: "right" as const }]
      : []),
    { id: "cohesio", label: "Cohesió", valor: (g) => g.cohesio, render: (g) => (g.cohesio == null ? "—" : pctText(g.cohesio * 100)), alinea: "right", ajuda: "Índex de Rice: 100 % = vota sempre en bloc" },
    { id: "preguntes", label: "Preguntes", valor: (g) => g.preguntes, alinea: "right" },
    { id: "satisf", label: "Ben respostes", valor: (g) => g.pctPreguntesSatisf, render: (g) => pctText(g.pctPreguntesSatisf), alinea: "right" },
    { id: "paraula", label: "Paraula", valor: (g) => g.segons, render: (g) => (g.segons ? durada(g.segons) : "—"), alinea: "right" },
    { id: "to", label: "To", valor: (g) => g.sentiment, render: (g) => (g.sentiment == null ? "—" : `${g.sentiment > 0 ? "+" : ""}${num(g.sentiment, 2)}`), alinea: "right", ajuda: "Sentiment mitjà: −1 negatiu … +1 positiu" },
    { id: "confrontacio", label: "Confrontació", valor: (g) => g.confrontacio, render: (g) => (g.confrontacio == null ? "—" : pctText(g.confrontacio * 100)), alinea: "right" },
    { id: "compromisos", label: "Compromisos", valor: (g) => g.compromisos, render: (g) => (g.compromisos ? `${g.compromisos} · ${pctText(g.pctCompliment)}` : "—"), alinea: "right" },
  ];

  const colsRegidors: Columna<ScoreRegidor>[] = [
    { id: "regidor", label: "Regidor/a", valor: (r) => refs.index.regidorPerId.get(r.regidorId)?.nom ?? r.regidorId, render: (r) => <RegidorRef id={r.regidorId} size={20} /> },
    { id: "paraula", label: "Paraula", valor: (r) => r.segons, render: (r) => (r.segons ? durada(r.segons) : "—"), alinea: "right" },
    { id: "plens", label: "Plens", valor: (r) => r.plensAmbParaula, alinea: "right", ajuda: "Plens en què ha parlat" },
    { id: "preguntes", label: "Preguntes", valor: (r) => r.preguntesFetes, alinea: "right" },
    { id: "rebudes", label: "Rebudes", valor: (r) => r.preguntesRebudes, alinea: "right", ajuda: "Preguntes que li han adreçat" },
    { id: "interaccions", label: "Interaccions", valor: (r) => r.interaccions, alinea: "right" },
    { id: "retrets", label: "Retrets", valor: (r) => r.retrets, alinea: "right" },
    { id: "dissidencies", label: "Vots dissidents", valor: (r) => r.dissidencies, alinea: "right" },
    { id: "compromisos", label: "Compromisos", valor: (r) => r.compromisos, render: (r) => (r.compromisos ? `${r.compromisosComplerts}/${r.compromisos}` : "—"), alinea: "right" },
    { id: "confrontacio", label: "Confrontació", valor: (r) => r.confrontacio, render: (r) => (r.confrontacio == null ? "—" : pctText(r.confrontacio * 100)), alinea: "right" },
  ];

  const regidors = totsRegidors ? c.scorecardRegidors : c.scorecardRegidors.slice(0, 15);
  const maxRebudes = Math.max(1, ...c.rendimentPreguntes.map((p) => p.rebudes));

  // Matriu qui → qui
  const graf = useMemo(() => {
    const ids = Array.from(new Set(c.grafInteraccions.flatMap((e) => [e.de, e.a])));
    const ordre = (id: string) => {
      const i = c.scorecardGrups.findIndex((g) => g.grupId === id);
      return i < 0 ? 999 : i;
    };
    ids.sort((x, y) => ordre(x) - ordre(y));
    const cel = new Map(c.grafInteraccions.map((e) => [`${e.de}>${e.a}`, e]));
    const max = Math.max(1, ...c.grafInteraccions.map((e) => e.n));
    return { ids, cel, max };
  }, [c]);

  return (
    <div className="space-y-12">
      <Bloc titol="Fitxa dels grups" subtitol="Calculat per Clio amb totes les anàlisis de ple acceptades. Fes clic a les capçaleres per ordenar.">
        {c.scorecardGrups.length ? (
          <>
            <Llegenda items={(Object.keys(COLOR_VOT) as Array<keyof typeof COLOR_VOT>).map((k) => ({ label: LABEL_VOT[k], color: COLOR_VOT[k] }))} />
            <div className="mt-8">
              <TaulaOrdenable files={c.scorecardGrups} columnes={colsGrups} clau={(g) => g.grupId} caption="Indicadors per grup municipal" destaca={(g) => g.propi} />
            </div>
          </>
        ) : (
          <Buit text="Encara no hi ha dades de grups." />
        )}
      </Bloc>

      <Bloc titol="Cohesió de vot" subtitol="Índex de Rice a partir dels vots individuals que trenquen la disciplina de grup. Llista dels dissidents amb l'enllaç al vot.">
        {c.cohesioGrups.length ? (
          <ul className="space-y-10">
            {c.cohesioGrups.map((g) => {
              const grup = grupPerClau(g.grupId, refs.index);
              return (
                <li key={g.grupId} className="space-y-4">
                  <div className="grid grid-cols-[110px_minmax(0,1fr)_56px] items-center gap-8">
                    <GrupRef id={g.grupId} />
                    <BarraValor valor={(g.rice ?? 0) * 100} max={100} color={colorDeGrup(grup)} label={`Cohesió de ${nomGrup(refs, g.grupId)}: ${pctText((g.rice ?? 0) * 100)}`} />
                    <span className="text-[12px] font-semibold tabular-nums text-right">{g.rice == null ? "—" : pctText(g.rice * 100)}</span>
                  </div>
                  <p className="text-[11px] text-text-tertiary pl-[118px] max-sm:pl-0">
                    {g.votacions} votacions{g.dividides ? ` · ${g.dividides} amb el grup dividit` : ""}
                  </p>
                  {g.dissidents.length > 0 && (
                    <ul className="pl-[118px] max-sm:pl-0 space-y-4">
                      {g.dissidents.slice(0, 5).map((x) => (
                        <li key={x.regidorId} className="flex flex-wrap items-center gap-6 text-[12px]">
                          <RegidorRef id={x.regidorId} size={18} mostraGrup={false} />
                          <span className="text-text-secondary tabular-nums">{x.vegades === 1 ? "1 vot diferent" : `${x.vegades} vots diferents`}</span>
                          {x.refs.slice(0, 3).map((r, i) => (
                            <TempsLink key={i} s={r.inici} pleId={r.pleId} />
                          ))}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <Buit text="Sense votacions per grup a les anàlisis." />
        )}
      </Bloc>

      <Bloc titol="Regidors" subtitol="Temps de paraula (transcripció) i activitat (anàlisis de ple).">
        {c.scorecardRegidors.length ? (
          <>
            <TaulaOrdenable files={regidors} columnes={colsRegidors} clau={(r) => r.regidorId} caption="Indicadors per regidor" ordreInicial={{ col: "paraula", desc: true }} destaca={(r) => !!r.propi} />
            {c.scorecardRegidors.length > 15 && (
              <button type="button" onClick={() => setTotsRegidors((v) => !v)} aria-expanded={totsRegidors} className="w-full mt-8 h-[32px] rounded-small text-[12px] font-semibold text-text-secondary hover:bg-background">
                {totsRegidors ? "Mostra'n menys" : `Mostra'ls tots (${c.scorecardRegidors.length})`}
              </button>
            )}
          </>
        ) : (
          <Buit text="Encara no hi ha dades de regidors." />
        )}
      </Bloc>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-12 items-start">
        <Bloc titol="Preguntes rebudes i respostes" subtitol="Per destinatari: quantes en rep i quantes es valoren com a ben respostes.">
          {c.rendimentPreguntes.length ? (
            <ul className="space-y-8">
              {c.rendimentPreguntes.slice(0, 12).map((p) => (
                <li key={p.regidorId} className="space-y-3">
                  <div className="flex items-center gap-6">
                    <RegidorRef id={p.regidorId} size={18} />
                    <span className="ml-auto text-[11px] tabular-nums text-text-secondary whitespace-nowrap">
                      {p.rebudes} rebudes · {pctText(p.pctSatisf)} ben respostes
                    </span>
                  </div>
                  <BarraApilada
                    alt={8}
                    label={`Preguntes a ${refs.index.regidorPerId.get(p.regidorId)?.nom ?? "regidor"}`}
                    segments={[
                      { clau: "s", label: "Ben respostes", valor: p.satisfactories, color: "#059669" },
                      { clau: "i", label: "Mal respostes", valor: p.insatisfactories, color: "#dc2626" },
                      { clau: "n", label: "Sense valorar", valor: Math.max(0, p.rebudes - p.satisfactories - p.insatisfactories), color: "#cbd5e1" },
                    ]}
                  />
                  <span className="sr-only">{`Escala relativa al màxim de ${maxRebudes}`}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Buit text="Sense preguntes amb destinatari a les anàlisis." />
          )}
        </Bloc>

        <Bloc titol="Qui interpel·la qui" subtitol="Rèpliques, retrets, al·lusions i confrontacions entre grups (files: qui ho fa; columnes: a qui).">
          {graf.ids.length >= 2 ? (
            <div className="space-y-8">
              <div className="overflow-x-auto -mx-14 px-14">
                <table className="border-separate border-spacing-[3px] text-[11px]">
                  <caption className="sr-only">Interaccions entre grups</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="sticky left-0 bg-surface z-10" />
                      {graf.ids.map((g) => (
                        <th key={g} scope="col" className="px-4 pb-4 font-semibold text-text-secondary max-w-[72px] truncate">
                          {nomGrup(refs, g)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {graf.ids.map((de) => (
                      <tr key={de}>
                        <th scope="row" className="sticky left-0 bg-surface z-10 pr-8 text-left font-semibold text-text-secondary whitespace-nowrap">
                          {nomGrup(refs, de)}
                        </th>
                        {graf.ids.map((a) => {
                          if (a === de) return <td key={a} className="w-[44px] h-[36px] rounded-[6px] bg-slate-50" aria-label="Mateix grup" />;
                          const e = graf.cel.get(`${de}>${a}`);
                          const t = e ? e.n / graf.max : 0;
                          return (
                            <td
                              key={a}
                              className="w-[44px] h-[36px] rounded-[6px] text-center font-semibold tabular-nums"
                              style={{ backgroundColor: e ? fonsCalor(t) : undefined, color: textCalor(t) }}
                              title={e ? `${nomGrup(refs, de)} → ${nomGrup(refs, a)}: ${e.n} interaccions, ${e.retrets} retrets` : "Cap"}
                            >
                              {e ? e.n : <span className="text-text-tertiary">·</span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <EscalaCalor min="Poques" max="Moltes interaccions" />
            </div>
          ) : (
            <Buit text="Sense prou interaccions entre grups." />
          )}
        </Bloc>
      </div>
    </div>
  );
}
