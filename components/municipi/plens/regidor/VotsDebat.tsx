"use client";

/**
 * Pestanyes «Vots» (sentit dels vots, trencaments de disciplina, propostes) i
 * «Debat» (preguntes, interaccions i relacions, to, posicions per punt).
 */

import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { RESULTAT_LABEL, SENTIT_LABEL, TIPUS_INTERACCIO_LABEL, type SentitVot } from "@/lib/municipi-plens-ia";
import type { FitxaPregunta, FitxaRegidor, FitxaRelacio } from "@/lib/municipi-regidor-fitxa";
import { SENTIT_CLS } from "../ia/comu";
import {
  BarraApilada, Bloc, Buit, CitaMoment, GrupXip, Kpi, Llegenda, LiniesTo, MomentLink, Origen, RegidorLink, etiquetaPle, fmtNum, fmtPct, plural, useFitxaRefs,
} from "./comu";

const SENTIT_COLOR: Record<SentitVot, string> = { FAVOR: "#059669", CONTRA: "#dc2626", ABSTENCIO: "#d97706", ABSENT: "#94a3b8", DIVIDIT: "#6366f1" };
const SENTITS: SentitVot[] = ["FAVOR", "CONTRA", "ABSTENCIO", "ABSENT"];
/** Postura d'una sola persona (les etiquetes de lib són en plural, per a grups) */
const POSTURA_LABEL: Record<string, string> = { DEFENSA: "Defensa", CRITICA: "Critica", QUESTIONA: "Qüestiona", NEUTRAL: "Neutral" };

function SentitXip({ s }: { s: SentitVot }) {
  return <span className={`inline-flex items-center h-[22px] px-6 rounded-pill border text-[11px] font-semibold whitespace-nowrap ${SENTIT_CLS[s]}`}>{SENTIT_LABEL[s]}</span>;
}

function Resultat({ r }: { r: string | null }) {
  if (!r) return null;
  const cls = r === "APROVAT" ? "text-emerald-700" : r === "REBUTJAT" ? "text-red-700" : "text-text-secondary";
  return <span className={`text-[11px] font-semibold ${cls}`}>{RESULTAT_LABEL[r] ?? r}</span>;
}

function Mostrar<T>({ items, max = 8, render, buit }: { items: T[]; max?: number; render: (x: T, i: number) => React.ReactNode; buit: string }) {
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

// ─── Vots ────────────────────────────────────────────────────────────────────

export function SeccioVots({ f }: { f: FitxaRegidor }) {
  const refs = useFitxaRefs();
  const v = f.vots;
  if (!f.qualitat.plensMandatAmbAnalisi) {
    return (
      <Bloc titol="Vots">
        <Buit text="Cap ple del seu mandat té encara l'anàlisi IA acceptada: els vots surten de les votacions que hi detecta (i de l'acta, si n'hi ha). Accepta anàlisis a «Anàlisi IA» per veure'ls aquí." />
      </Bloc>
    );
  }
  const segments = SENTITS.map((s) => ({ clau: s, label: SENTIT_LABEL[s], valor: v.perSentit[s], color: SENTIT_COLOR[s] }));
  return (
    <div className="space-y-12">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
        <Kpi label="Votacions" valor={fmtNum(v.votacions)} detall={`${fmtNum(v.individuals)} amb vot individual registrat`} />
        <Kpi label="Coincidència amb el grup" valor={fmtPct(v.coincidenciaGrup)} detall="Sense comptar absències" />
        <Kpi label="Trencaments de disciplina" valor={fmtNum(v.trencaments.length)} tone={v.trencaments.length ? "dolent" : null} detall="Vots diferents del seu grup" />
        <Kpi label="Absències" valor={fmtNum(v.perSentit.ABSENT)} detall={v.votacions ? fmtPct((v.perSentit.ABSENT / v.votacions) * 100) : undefined} />
      </div>

      <Bloc titol="Sentit dels vots" subtitol="Vot individual si l'anàlisi el registra; si no, el del seu grup aquell dia." accions={<Origen tipus="IA" />}>
        <BarraApilada segments={segments} label="Sentit dels vots" alt={14} />
        <div className="mt-8">
          <Llegenda items={segments.map((s) => ({ label: s.label, color: s.color, valor: fmtNum(s.valor) }))} />
        </div>
      </Bloc>

      <Bloc titol={`Trencaments de disciplina de grup (${v.trencaments.length})`} accions={<Origen tipus="IA" />}>
        <Mostrar
          items={v.trencaments}
          buit="No consta cap vot diferent del del seu grup."
          render={(t, i) => (
            <li key={i} className="py-8 flex flex-col sm:flex-row sm:items-center gap-6">
              <div className="flex-1 min-w-0">
                <p className="text-[13px] text-text-primary leading-snug">{t.punt}</p>
                <p className="mt-3 flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
                  <GrupXip id={t.grupId} /> <SentitXip s={t.sentitGrup} /> <span aria-hidden>→</span> <span className="font-semibold text-text-primary">Ell/a:</span> <SentitXip s={t.sentitPropi} /> <Resultat r={t.resultat} />
                </p>
              </div>
              <MomentLink pleId={t.pleId} inici={t.inici} ambPle className="self-start sm:self-center" />
            </li>
          )}
        />
      </Bloc>

      <div className="grid gap-12 lg:grid-cols-2">
        <Bloc titol="Darreres votacions" accions={<Origen tipus="IA" />}>
          <Mostrar
            items={v.darreres}
            max={8}
            buit="Sense votacions registrades."
            render={(d, i) => (
              <li key={i} className="py-6 flex items-start gap-8">
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] text-text-primary leading-snug line-clamp-2" title={d.punt}>{d.punt}</p>
                  <p className="mt-2 text-[11px] text-text-tertiary">{etiquetaPle(refs.plens.get(d.pleId), true)} · <Resultat r={d.resultat} />{d.individual ? " · vot individual" : ""}</p>
                </div>
                <SentitXip s={d.sentit} />
              </li>
            )}
          />
        </Bloc>
        <Bloc titol={`Propostes presentades (${f.propostes.length})`} accions={<Origen tipus="IA" />}>
          <Mostrar
            items={f.propostes}
            max={8}
            buit="No consta cap proposta, moció o prec presentat per ell/a."
            render={(p, i) => (
              <li key={i} className="py-6 flex items-start gap-8">
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] text-text-primary leading-snug">{p.titol}</p>
                  <p className="mt-2 text-[11px] text-text-tertiary">
                    {p.tipus ? `${p.tipus.charAt(0)}${p.tipus.slice(1).toLowerCase()} · ` : ""}
                    <Resultat r={p.resultat} />
                  </p>
                </div>
                <MomentLink pleId={p.pleId} inici={p.inici} ambPle />
              </li>
            )}
          />
        </Bloc>
      </div>
    </div>
  );
}

// ─── Debat ───────────────────────────────────────────────────────────────────

function Pregunta({ q, direccio }: { q: FitxaPregunta; direccio: "FETA" | "REBUDA" }) {
  return (
    <li className="py-8 space-y-4">
      <div className="flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
        {direccio === "FETA" ? <ArrowUpRight size={12} className="text-text-tertiary" aria-hidden /> : <ArrowDownLeft size={12} className="text-text-tertiary" aria-hidden />}
        <span>{direccio === "FETA" ? "A" : "De"}</span>
        <RegidorLink id={q.altreRegidorId} size={18} />
        {q.satisfactoria === true && <span className="inline-flex h-[20px] items-center px-6 rounded-pill bg-emerald-50 text-emerald-800 text-[10px] font-semibold">Resposta satisfactòria</span>}
        {q.satisfactoria === false && <span className="inline-flex h-[20px] items-center px-6 rounded-pill bg-red-50 text-red-700 text-[10px] font-semibold">No respon la pregunta</span>}
      </div>
      <CitaMoment text={q.pregunta} pleId={q.pleId} inici={q.inici} />
      {q.resposta && (
        <p className="pl-10 text-[12px] text-text-secondary leading-relaxed">
          <span className="font-semibold text-text-primary">Resposta: </span>
          {q.resposta}
          {q.respostaInici != null && <MomentLink pleId={q.pleId} inici={q.respostaInici} className="ml-6 align-middle" />}
        </p>
      )}
    </li>
  );
}

function FilesRelacio({ items, buit }: { items: FitxaRelacio[]; buit: string }) {
  if (!items.length) return <Buit text={buit} />;
  const max = Math.max(1, ...items.map((x) => x.n));
  return (
    <ul className="space-y-8">
      {items.slice(0, 10).map((x) => (
        <li key={`${x.esGrup}-${x.id}`} className="min-w-0">
          <div className="flex items-center justify-between gap-8">
            <span className="min-w-0">{x.esGrup ? <GrupXip id={x.id} /> : <RegidorLink id={x.id} size={20} />}</span>
            <span className="shrink-0 text-[11px] tabular-nums text-text-secondary">
              <span className="font-semibold text-text-primary">{x.n}</span>
              {x.retrets ? ` · ${x.retrets} retrets` : ""}
              {x.acords ? ` · ${x.acords} acords` : ""}
              {x.confrontacio != null ? ` · confr. ${fmtNum(x.confrontacio * 100)}` : ""}
            </span>
          </div>
          <div className="mt-3 flex h-[6px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
            <span className="h-full bg-red-400" style={{ width: `${(x.retrets / max) * 100}%` }} />
            <span className="h-full bg-emerald-400" style={{ width: `${(x.acords / max) * 100}%` }} />
            <span className="h-full bg-slate-400" style={{ width: `${(Math.max(0, x.n - x.retrets - x.acords) / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SeccioDebat({ f }: { f: FitxaRegidor }) {
  const refs = useFitxaRefs();
  const p = f.preguntes;
  const it = f.interaccions;
  const ambTo = f.serie.filter((s) => s.to);
  const [vistaInter, setVistaInter] = useState<"FETA" | "REBUDA">("FETA");
  const posturaSeg = (["DEFENSA", "CRITICA", "QUESTIONA", "NEUTRAL"] as const).map((k) => ({
    clau: k,
    label: POSTURA_LABEL[k],
    valor: f.perPostura[k] ?? 0,
    color: { DEFENSA: "#059669", CRITICA: "#dc2626", QUESTIONA: "#d97706", NEUTRAL: "#94a3b8" }[k],
  }));
  if (!f.qualitat.plensAmbAnalisi) {
    return (
      <Bloc titol="Debat">
        <Buit text="Les preguntes, les interaccions, el to i les posicions surten de l'anàlisi IA de cada ple. Encara no n'hi ha cap d'acceptada." />
      </Bloc>
    );
  }
  return (
    <div className="space-y-12">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
        <Kpi label="Preguntes fetes" valor={fmtNum(p.fetes.length)} detall={p.pctSatisfFetes != null ? `${fmtPct(p.pctSatisfFetes)} amb resposta satisfactòria` : "Sense valoració"} />
        <Kpi label="Preguntes rebudes" valor={fmtNum(p.rebudes.length)} detall={p.pctSatisfRebudes != null ? `Respon satisfactòriament el ${fmtPct(p.pctSatisfRebudes)}` : "Sense valoració"} />
        <Kpi label="Interaccions que inicia" valor={fmtNum(it.fetes)} detall={`${fmtNum((it.perTipusFetes.RETRET ?? 0) + (it.perTipusFetes.INTERRUPCIO ?? 0) + (it.perTipusFetes["AL·LUSIO"] ?? 0))} retrets, interrupcions o al·lusions`} />
        <Kpi label="Interaccions que rep" valor={fmtNum(it.rebudes)} detall={`+ ${fmtNum(it.rebudesGrup)} adreçades al seu grup`} />
      </div>

      <div className="grid gap-12 lg:grid-cols-2">
        <Bloc titol="A qui s'adreça" subtitol="Barres: vermell = retrets, verd = acords, gris = altres." accions={<Origen tipus="IA" />}>
          <FilesRelacio items={it.objectius} buit="No consta que s'adreci a ningú en concret." />
        </Bloc>
        <Bloc titol="Qui se li adreça" accions={<Origen tipus="IA" />}>
          <FilesRelacio items={it.origens} buit="No consta que ningú s'hi adreci directament." />
        </Bloc>
      </div>

      <Bloc
        titol="Evolució del to"
        subtitol={`Mitjanes: sentiment ${fmtNum(f.to.sentiment, 2)} (−1…1), confrontació ${fmtNum(f.to.confrontacio, 2)}, formalitat ${fmtNum(f.to.formalitat, 2)}, càrrega emocional ${fmtNum(f.to.carregaEmocional, 2)} (0…1) · ${plural(f.to.plens, "ple", "plens")} amb dades.`}
        accions={<Origen tipus="IA" />}
      >
        {ambTo.length >= 2 ? (
          <>
            <LiniesTo
              label="Evolució del to per ple"
              n={ambTo.length}
              etiquetes={ambTo.map((s) => etiquetaPle(refs.plens.get(s.pleId), true))}
              series={[
                { clau: "sent", label: "Sentiment (reescalat 0…1)", color: "#059669", valors: ambTo.map((s) => (s.to!.sentiment == null ? null : (s.to!.sentiment + 1) / 2)) },
                { clau: "conf", label: "Confrontació", color: "#dc2626", valors: ambTo.map((s) => s.to!.confrontacio) },
                { clau: "form", label: "Formalitat", color: "#0f4c81", valors: ambTo.map((s) => s.to!.formalitat) },
              ]}
            />
            <div className="mt-6 flex flex-wrap items-center justify-between gap-8">
              <Llegenda items={[{ label: "Sentiment", color: "#059669" }, { label: "Confrontació", color: "#dc2626" }, { label: "Formalitat", color: "#0f4c81" }]} />
              <span className="text-[10px] text-text-tertiary tabular-nums">
                {etiquetaPle(refs.plens.get(ambTo[0].pleId), true)} – {etiquetaPle(refs.plens.get(ambTo[ambTo.length - 1].pleId), true)}
              </span>
            </div>
          </>
        ) : (
          <Buit text="Cal el to per regidor de com a mínim dos plens per dibuixar-ne l'evolució." />
        )}
      </Bloc>

      <Bloc titol={`Interaccions (${it.items.length})`} accions={<Origen tipus="IA" />}>
        <div role="tablist" aria-label="Direcció de les interaccions" className="inline-flex p-2 gap-2 rounded-small bg-background border border-border mb-8">
          {(["FETA", "REBUDA"] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={vistaInter === d}
              onClick={() => setVistaInter(d)}
              className={`h-[28px] px-10 rounded-[6px] text-[12px] font-semibold ${vistaInter === d ? "bg-surface shadow-card text-text-primary" : "text-text-secondary hover:text-text-primary"}`}
            >
              {d === "FETA" ? "Que inicia" : "Que rep"}
            </button>
          ))}
        </div>
        <Mostrar
          items={it.items.filter((x) => x.direccio === vistaInter)}
          buit="Cap interacció registrada."
          render={(x, i) => (
            <li key={i} className="py-8 space-y-4">
              <div className="flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
                <span className="font-semibold text-text-primary">{TIPUS_INTERACCIO_LABEL[x.tipus] ?? x.tipus}</span>
                <span>{x.direccio === "FETA" ? "a" : "de"}</span>
                {x.altreRegidorId ? <RegidorLink id={x.altreRegidorId} size={18} /> : <GrupXip id={x.altreGrupId} />}
                {x.confrontacio != null && <span className="tabular-nums">· confrontació {fmtNum(x.confrontacio * 100)}</span>}
              </div>
              <CitaMoment text={x.cita} pleId={x.pleId} inici={x.inici} />
            </li>
          )}
        />
      </Bloc>

      <div className="grid gap-12 lg:grid-cols-2">
        <Bloc titol={`Preguntes que fa (${p.fetes.length})`} accions={<Origen tipus="IA" />}>
          <Mostrar items={p.fetes} max={5} buit="No consta cap pregunta seva." render={(q, i) => <Pregunta key={i} q={q} direccio="FETA" />} />
        </Bloc>
        <Bloc titol={`Preguntes que rep (${p.rebudes.length})`} accions={<Origen tipus="IA" />}>
          <Mostrar items={p.rebudes} max={5} buit="No consta cap pregunta adreçada a ell/a." render={(q, i) => <Pregunta key={i} q={q} direccio="REBUDA" />} />
        </Bloc>
      </div>

      <Bloc titol={`Posicions en els punts de l'ordre del dia (${f.posicions.length})`} accions={<Origen tipus="IA" />}>
        {f.posicions.length > 0 && (
          <div className="mb-10 space-y-6">
            <BarraApilada segments={posturaSeg} label="Posicions per postura" />
            <Llegenda items={posturaSeg.map((s) => ({ label: s.label, color: s.color, valor: fmtNum(s.valor) }))} />
          </div>
        )}
        <Mostrar
          items={f.posicions}
          buit="No consta cap posició seva en els punts analitzats."
          render={(x, i) => (
            <li key={i} className="py-8 space-y-4">
              <p className="text-[13px] text-text-primary leading-snug">
                <span className="font-semibold">{POSTURA_LABEL[x.postura] ?? x.postura}</span> · {x.punt}
              </p>
              {x.arguments.length > 0 && (
                <ul className="list-disc pl-18 text-[12px] text-text-secondary space-y-2">
                  {x.arguments.slice(0, 4).map((a, k) => (
                    <li key={k}>{a}</li>
                  ))}
                </ul>
              )}
              <CitaMoment text={x.cita} pleId={x.pleId} inici={x.inici} />
            </li>
          )}
        />
      </Bloc>
    </div>
  );
}
