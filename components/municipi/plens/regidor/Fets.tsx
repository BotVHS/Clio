"use client";

/**
 * Pestanya «Compromisos i fets»: compromisos amb el seu estat, verificació de
 * fets (veredictes), contradiccions, cites clau, alertes i oportunitats de la
 * transversal, anuncis i indicadors propis.
 */

import { useState } from "react";
import { AlertTriangle, Quote } from "lucide-react";
import { ESTAT_COMPROMIS, ESTAT_COMPROMIS_LABEL, TIPUS_COMPROMIS_LABEL, VEREDICTE, type EstatCompromis } from "@/lib/municipi-plens-ia";
import type { FitxaRegidor } from "@/lib/municipi-regidor-fitxa";
import { EstatCompromisBadge } from "../ia/comu";
import {
  PRIORITAT_CLS, PRIORITAT_LABEL, TIPUS_ALERTA_LABEL, TIPUS_CONTRADICCIO_LABEL, TIPUS_NOVETAT_LABEL, US_CITA_LABEL, VEREDICTE_CLS, VEREDICTE_COLOR, VEREDICTE_LABEL,
} from "../ia/transversal/etiquetes";
import { BarraApilada, Bloc, Buit, CitaMoment, Kpi, Llegenda, MomentLink, Origen, dataCurta, etiquetaPle, fmtNum, fmtPct, useFitxaRefs } from "./comu";

const ESTAT_COLOR: Record<EstatCompromis, string> = {
  PENDENT_VERIFICACIO: "#f59e0b",
  EN_CURS: "#0ea5e9",
  COMPLERT: "#10b981",
  PARCIAL: "#14b8a6",
  INCOMPLERT: "#ef4444",
  DESCARTAT: "#94a3b8",
};

function Llista<T>({ items, max = 6, render, buit }: { items: T[]; max?: number; render: (x: T, i: number) => React.ReactNode; buit: string }) {
  const [tots, setTots] = useState(false);
  if (!items.length) return <Buit text={buit} />;
  const v = tots ? items : items.slice(0, max);
  return (
    <>
      <ul className="divide-y divide-border">{v.map(render)}</ul>
      {items.length > max && (
        <button type="button" onClick={() => setTots((x) => !x)} aria-expanded={tots} className="w-full mt-6 h-[32px] rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background">
          {tots ? "Mostra'n menys" : `Mostra'ls tots (${items.length})`}
        </button>
      )}
    </>
  );
}

export function SeccioFets({ f }: { f: FitxaRegidor }) {
  const refs = useFitxaRefs();
  const c = f.compromisos;
  const ver = f.verificacions;
  const nVer = ver.items.length;
  const falsos = ver.perVeredicte.FALS + ver.perVeredicte.ENGANYOS;
  const segEstat = ESTAT_COMPROMIS.map((e) => ({ clau: e, label: ESTAT_COMPROMIS_LABEL[e], valor: c.perEstat[e], color: ESTAT_COLOR[e] }));
  const segVer = VEREDICTE.map((v) => ({ clau: v, label: VEREDICTE_LABEL[v], valor: ver.perVeredicte[v], color: VEREDICTE_COLOR[v] }));

  return (
    <div className="space-y-12">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
        <Kpi label="Compromisos" valor={fmtNum(c.items.length)} detall={`${fmtNum(c.items.filter((x) => x.vencut).length)} vençuts i oberts`} />
        <Kpi label="Grau de compliment" valor={fmtPct(c.pctCompliment)} detall="(complerts + ½ parcials) / avaluats" />
        <Kpi label="Afirmacions verificades" valor={fmtNum(nVer)} detall={nVer ? `${fmtNum(ver.perVeredicte.CERT)} certes` : "Cap encara"} />
        <Kpi label="Falses o enganyoses" valor={fmtNum(falsos)} tone={falsos ? "dolent" : null} detall={nVer ? fmtPct((falsos / nVer) * 100) : undefined} />
      </div>

      <Bloc titol={`Compromisos (${c.items.length})`} subtitol="Compromisos i anuncis registrats a partir de les anàlisis IA, amb el seguiment." accions={<Origen tipus="IA" />}>
        {c.items.length > 0 && (
          <div className="mb-10 space-y-6">
            <BarraApilada segments={segEstat} label="Compromisos per estat" />
            <Llegenda items={segEstat.filter((s) => s.valor).map((s) => ({ label: s.label, color: s.color, valor: fmtNum(s.valor) }))} />
          </div>
        )}
        <Llista
          items={c.items}
          buit="No consta cap compromís seu."
          render={(x) => (
            <li key={x.id} className="py-8 space-y-4">
              <div className="flex flex-wrap items-center gap-6">
                <span className="text-[11px] font-bold tabular-nums text-text-tertiary">#{String(x.numero).padStart(3, "0")}</span>
                <EstatCompromisBadge estat={x.estat} />
                {x.vencut && (
                  <span className="inline-flex items-center gap-3 h-[20px] px-6 rounded-pill bg-red-50 text-red-700 text-[10px] font-semibold">
                    <AlertTriangle size={10} aria-hidden /> Vençut
                  </span>
                )}
                <span className="text-[11px] text-text-tertiary">
                  {TIPUS_COMPROMIS_LABEL[x.tipus] ?? x.tipus}
                  {x.tema ? ` · ${x.tema}` : ""}
                  {x.dataPrevista ? ` · previst ${dataCurta(x.dataPrevista)}` : ""}
                </span>
              </div>
              <p className="text-[13px] text-text-primary leading-snug">{x.text}</p>
              <CitaMoment text={x.cita} pleId={x.pleId} inici={x.inici} />
            </li>
          )}
        />
      </Bloc>

      <Bloc titol={`Verificació de fets (${nVer})`} subtitol="Afirmacions seves contrastades a l'anàlisi transversal vigent." accions={<Origen tipus="TRANSVERSAL" />}>
        {!f.qualitat.transversal.disponible ? (
          <Buit text="Encara no hi ha cap anàlisi transversal acceptada." />
        ) : (
          <>
            {nVer > 0 && (
              <div className="mb-10 space-y-6">
                <BarraApilada segments={segVer} label="Afirmacions per veredicte" />
                <Llegenda items={segVer.filter((s) => s.valor).map((s) => ({ label: s.label, color: s.color, valor: fmtNum(s.valor) }))} />
              </div>
            )}
            <Llista
              items={ver.items}
              buit="Cap afirmació seva verificada a la transversal."
              render={(v, i) => (
                <li key={i} className="py-8 space-y-4">
                  <div className="flex flex-wrap items-center gap-6">
                    <span className={`inline-flex items-center h-[22px] px-8 rounded-pill border text-[11px] font-semibold ${VEREDICTE_CLS[v.veredicte]}`}>{VEREDICTE_LABEL[v.veredicte]}</span>
                    <span className="text-[11px] text-text-tertiary">
                      Confiança {fmtPct(v.confianca * 100)}
                      {v.tema ? ` · ${v.tema}` : ""}
                    </span>
                  </div>
                  <CitaMoment text={v.afirmacio} pleId={v.ref.pleId} inici={v.ref.inici} />
                  <p className="text-[12px] text-text-secondary leading-relaxed">{v.evidencia}</p>
                  {v.dadaCorrecta && (
                    <p className="text-[12px] text-text-primary">
                      <span className="font-semibold">Dada correcta: </span>
                      {v.dadaCorrecta}
                    </p>
                  )}
                </li>
              )}
            />
          </>
        )}
      </Bloc>

      <Bloc titol={`Contradiccions (${f.contradiccions.length})`} subtitol="Dins d'un ple (anàlisi del ple) o entre plens (transversal), de més a menys greus." accions={<Origen tipus="IA" />}>
        <Llista
          items={f.contradiccions}
          buit="No consta cap contradicció seva."
          render={(x, i) => (
            <li key={i} className="py-8 space-y-6">
              <div className="flex flex-wrap items-center gap-6 text-[11px] text-text-tertiary">
                <span className="font-semibold text-text-secondary">{x.origen === "PLE" ? "En un mateix ple" : "Entre plens"}</span>
                {x.tipus && <span>· {TIPUS_CONTRADICCIO_LABEL[x.tipus] ?? x.tipus}</span>}
                {x.gravetat != null && <span>· gravetat {fmtNum(x.gravetat * 100)}</span>}
                {x.explotable && <span className="inline-flex h-[20px] items-center px-6 rounded-pill bg-amber-50 text-amber-800 font-semibold">Explotable</span>}
              </div>
              <p className="text-[13px] text-text-primary leading-snug">{x.titol}</p>
              <div className="grid gap-6 sm:grid-cols-2">
                <div className="rounded-small bg-background border border-border p-8 space-y-4">
                  <p className="text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary">Abans</p>
                  <CitaMoment text={x.a.text ?? x.a.cita} pleId={x.a.pleId} inici={x.a.inici} />
                </div>
                {x.b && (
                  <div className="rounded-small bg-background border border-border p-8 space-y-4">
                    <p className="text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary">Després</p>
                    <CitaMoment text={x.b.text ?? x.b.cita} pleId={x.b.pleId} inici={x.b.inici} />
                  </div>
                )}
              </div>
              {x.nota && <p className="text-[12px] text-text-secondary">{x.nota}</p>}
            </li>
          )}
        />
      </Bloc>

      <div className={`grid gap-12 ${f.anuncis.length ? "lg:grid-cols-2" : ""}`}>
        <Bloc titol={`Cites clau (${f.citesClau.length})`} accions={<Origen tipus="TRANSVERSAL" />}>
          <Llista
            items={f.citesClau}
            buit="Cap cita destacada a la transversal."
            render={(x, i) => (
              <li key={i} className="py-8 space-y-4">
                <p className="flex items-center gap-6 text-[11px] text-text-tertiary">
                  <Quote size={11} aria-hidden /> {x.tema} · {US_CITA_LABEL[x.us] ?? x.us} · impacte {fmtNum(x.impacte * 100)}
                </p>
                <CitaMoment text={x.cita} pleId={x.ref.pleId} inici={x.ref.inici} />
              </li>
            )}
          />
        </Bloc>
        {f.anuncis.length > 0 && (
        <Bloc titol={`Anuncis (${f.anuncis.length})`} accions={<Origen tipus="IA" />}>
          <Llista
            items={f.anuncis}
            buit="No consta cap anunci seu."
            render={(x, i) => (
              <li key={i} className="py-6 flex items-start gap-8">
                <p className="flex-1 min-w-0 text-[12px] text-text-primary leading-snug">{x.text}</p>
                <MomentLink pleId={x.pleId} inici={x.inici} ambPle />
              </li>
            )}
          />
        </Bloc>
        )}
      </div>

      {(f.alertes.length > 0 || f.oportunitats.length > 0 || f.indicadors.length > 0) && (
        <div className="grid gap-12 lg:grid-cols-2">
          {f.alertes.length > 0 && (
            <Bloc titol={`Alertes i novetats (${f.alertes.length})`} accions={<Origen tipus="TRANSVERSAL" />}>
              <Llista
                items={f.alertes}
                buit=""
                render={(a, i) => (
                  <li key={i} className="py-8 space-y-4">
                    <p className="text-[11px] font-semibold text-text-secondary">
                      {TIPUS_ALERTA_LABEL[a.tipus] ?? TIPUS_NOVETAT_LABEL[a.tipus] ?? a.tipus}
                      {a.nivell ? ` · ${PRIORITAT_LABEL[a.nivell as keyof typeof PRIORITAT_LABEL] ?? a.nivell}` : ""}
                    </p>
                    <p className="text-[12px] text-text-primary leading-snug">{a.text}</p>
                    {a.refs.length > 0 && (
                      <div className="flex flex-wrap gap-4">
                        {a.refs.slice(0, 4).map((r, k) => (
                          <MomentLink key={k} pleId={r.pleId} inici={r.inici} ambPle />
                        ))}
                      </div>
                    )}
                  </li>
                )}
              />
            </Bloc>
          )}
          {f.oportunitats.length > 0 && (
            <Bloc titol={`Oportunitats davant seu (${f.oportunitats.length})`} subtitol="Per al nostre grup, segons la transversal." accions={<Origen tipus="TRANSVERSAL" />}>
              <Llista
                items={f.oportunitats}
                buit=""
                render={(o, i) => (
                  <li key={i} className="py-8 space-y-4">
                    <div className="flex flex-wrap items-center gap-6">
                      <span className={`inline-flex h-[20px] items-center px-6 rounded-pill border text-[10px] font-semibold ${PRIORITAT_CLS[o.prioritat as keyof typeof PRIORITAT_CLS] ?? ""}`}>
                        {PRIORITAT_LABEL[o.prioritat as keyof typeof PRIORITAT_LABEL] ?? o.prioritat}
                      </span>
                      <span className="text-[11px] text-text-tertiary">{o.tema}</span>
                    </div>
                    <p className="text-[13px] font-semibold text-text-primary">{o.titol}</p>
                    <p className="text-[12px] text-text-secondary">{o.accio}</p>
                  </li>
                )}
              />
            </Bloc>
          )}
          {f.indicadors.length > 0 && (
            <Bloc titol="Indicadors propis (transversal)" accions={<Origen tipus="TRANSVERSAL" />}>
              <ul className="space-y-8">
                {f.indicadors.map((ind) => {
                  const darrer = ind.serie[ind.serie.length - 1];
                  return (
                    <li key={ind.clau} className="flex items-baseline justify-between gap-8 text-[12px]">
                      <span className="text-text-secondary">{ind.titol}</span>
                      <span className="tabular-nums font-semibold text-text-primary">
                        {darrer ? `${fmtNum(darrer.valor, 1)}${ind.unitat ? ` ${ind.unitat}` : ""}` : "—"}
                        {darrer && <span className="ml-6 font-normal text-text-tertiary">{etiquetaPle(refs.plens.get(darrer.pleId), true)}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Bloc>
          )}
        </div>
      )}
    </div>
  );
}
