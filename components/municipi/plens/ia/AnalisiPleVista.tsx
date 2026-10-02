"use client";

/**
 * Presentació llegible d'una anàlisi IA d'un ple (AnalisiPle v2, o v1 antiga
 * normalitzada): resum, punts de l'ordre del dia amb la votació de cada grup,
 * posicions i arguments, acords, preguntes, compromisos, temes, to del
 * discurs, confrontacions, paraules clau, moments clau, contradiccions i
 * limitacions. Cada evidència amb temps és un enllaç que salta al vídeo.
 *
 * S'usa al visor del ple (amb reproductor: onSeek) i a la previsualització de
 * la quarantena (sense reproductor: enllaços a /plens/{id}?t=).
 * Les referències es resolen amb AnalisiRefsProvider (vegeu comu.tsx).
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle, CalendarClock, ChevronDown, CircleHelp, FileCheck2, FileText, Flag, Gauge, Hash, ListOrdered, Megaphone, MessagesSquare,
  Repeat2, Sparkles, Swords, Tags, Timer, Vote,
} from "lucide-react";
import type { AnalisiPle, SentitVot } from "@/lib/municipi-plens-ia";
import {
  Cita, GrupRef, Indicador, LlistaLimitada, QuiRef, RegidorRef, ResultatBadge, SENTIT_CLS, SENTIT_LABEL, Seccio, TIPUS_COMPROMIS_LABEL,
  TIPUS_INTERACCIO_LABEL, TIPUS_PUNT_LABEL, TempsLink, TipusBadge, VotChip, POSTURA_CLS, POSTURA_LABEL, dataCurta, durada, etiquetaCls,
  nomGrup, nomRegidor, plural, useRefs,
} from "./comu";
import { colorDeGrup, grupPerClau } from "../regidors-ui";

type Punt = AnalisiPle["punts"][number];

const SECCIONS_OBERTES = ["ia-punts", "ia-votacions"];

export function AnalisiPleVista({
  analisi,
  v1 = false,
  idPrefix = "ia",
  scrollCls,
}: {
  analisi: AnalisiPle;
  v1?: boolean;
  /** Prefix dels ids de les seccions (n'hi pot haver més d'una a la pàgina) */
  idPrefix?: string;
  /** Marge de desplaçament de les seccions (p. ex. sota el reproductor enganxat del visor) */
  scrollCls?: string;
}) {
  const [obertes, setObertes] = useState<Set<string>>(() => new Set(SECCIONS_OBERTES.map((s) => s.replace(/^ia/, idPrefix))));
  const a = analisi;
  const sid = (k: string) => `${idPrefix}-${k}`;
  const commuta = (id: string) =>
    setObertes((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const obre = (id: string) => {
    setObertes((s) => new Set(s).add(id));
    const suau = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: suau ? "smooth" : "auto" }));
  };

  // Les votacions «soltes» (v1 o sense punts) només es mostren si els punts no en porten
  const votacionsSoltes = a.punts.every((p) => !p.votacio) ? a.votacions : [];
  const nCompromisos = a.compromisos.length + a.anuncis.length;
  const teTo = !!(a.to?.global || (a.to?.perGrup && Object.keys(a.to.perGrup).length) || (a.to?.perRegidor && Object.keys(a.to.perRegidor).length));

  const seccions: Array<{ id: string; titol: string; n: number; icon: React.ReactNode; cos: () => React.ReactNode }> = [
    { id: sid("punts"), titol: "Punts de l'ordre del dia", n: a.punts.length, icon: <ListOrdered size={14} />, cos: () => <Punts punts={a.punts} /> },
    { id: sid("votacions"), titol: "Votacions", n: votacionsSoltes.length, icon: <Vote size={14} />, cos: () => <Votacions votacions={votacionsSoltes} /> },
    { id: sid("acords"), titol: "Acords", n: a.acords.length, icon: <FileCheck2 size={14} />, cos: () => <Acords acords={a.acords} /> },
    { id: sid("preguntes"), titol: "Preguntes i respostes", n: a.preguntes.length, icon: <CircleHelp size={14} />, cos: () => <Preguntes preguntes={a.preguntes} /> },
    { id: sid("propostes"), titol: "Propostes i mocions", n: a.propostes.length, icon: <Flag size={14} />, cos: () => <Propostes propostes={a.propostes} /> },
    { id: sid("compromisos"), titol: "Compromisos i anuncis", n: nCompromisos, icon: <Megaphone size={14} />, cos: () => <Compromisos a={a} /> },
    { id: sid("temes"), titol: "Temes tractats", n: a.temes.length, icon: <Tags size={14} />, cos: () => <Temes temes={a.temes} /> },
    { id: sid("to"), titol: "To del debat", n: teTo ? Object.keys(a.to?.perGrup ?? {}).length || 1 : 0, icon: <Gauge size={14} />, cos: () => <ToDebat to={a.to!} /> },
    { id: sid("confrontacions"), titol: "Confrontacions", n: a.confrontacions.length, icon: <Swords size={14} />, cos: () => <Confrontacions items={a.confrontacions} /> },
    { id: sid("interaccions"), titol: "Interaccions", n: a.interaccions.length, icon: <MessagesSquare size={14} />, cos: () => <Interaccions items={a.interaccions} /> },
    { id: sid("paraules"), titol: "Paraules clau", n: a.paraulesClau.length, icon: <Hash size={14} />, cos: () => <ParaulesClau items={a.paraulesClau} /> },
    { id: sid("moments"), titol: "Moments clau", n: a.momentsClau.length, icon: <Sparkles size={14} />, cos: () => <MomentsClau items={a.momentsClau} /> },
    { id: sid("contradiccions"), titol: "Contradiccions", n: a.contradiccions.length, icon: <Repeat2 size={14} />, cos: () => <Contradiccions items={a.contradiccions} /> },
  ].filter((s) => s.n > 0);

  return (
    <div className="space-y-12">
      {a.resum && <Resum text={a.resum} />}

      {v1 && (
        <p className="text-[12px] text-text-secondary bg-background border border-border rounded-small px-10 py-8">
          Anàlisi en format antic: només inclou resum, temes, votacions i acords.
        </p>
      )}

      {a.limitacions.length > 0 && (
        <div role="note" className="rounded-small border border-amber-200 bg-amber-50 px-12 py-10">
          <p className="flex items-center gap-6 text-[12px] font-semibold text-amber-800">
            <AlertTriangle size={13} aria-hidden /> Limitacions indicades per la IA
          </p>
          <ul className="mt-6 space-y-3 list-disc pl-18 text-[12px] text-amber-900 leading-relaxed">
            {a.limitacions.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      )}

      {seccions.length > 2 && (
        <nav aria-label="Seccions de l'anàlisi" className="-mx-2 overflow-x-auto hide-scrollbar">
          <ul className="flex gap-6 px-2 pb-2 w-max">
            {seccions.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => obre(s.id)}
                  className="inline-flex items-center gap-5 h-[32px] px-10 rounded-pill border border-border bg-surface text-[12px] font-medium text-text-secondary hover:text-text-primary hover:border-slate-300 whitespace-nowrap"
                >
                  {s.titol}
                  <span className="text-[11px] tabular-nums text-text-tertiary">{s.n}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {seccions.map((s) => (
        <Seccio key={s.id} id={s.id} className={scrollCls} titol={s.titol} n={s.id.endsWith("-to") ? undefined : s.n} icon={s.icon} obert={obertes.has(s.id)} onToggle={() => commuta(s.id)}>
          {s.cos()}
        </Seccio>
      ))}

      {seccions.length === 0 && !a.resum && <p className="text-[13px] text-text-secondary">Aquesta anàlisi no conté cap element.</p>}
    </div>
  );
}

// ─── Resum ───────────────────────────────────────────────────────────────────

function Resum({ text }: { text: string }) {
  const [obert, setObert] = useState(false);
  const llarg = text.length > 700;
  return (
    <section aria-labelledby="ia-resum-t" className="bg-surface border border-border rounded-card shadow-card px-14 py-12">
      <h3 id="ia-resum-t" className={etiquetaCls}>
        Resum executiu
      </h3>
      <p className={`mt-6 text-[13px] leading-relaxed text-text-primary whitespace-pre-line break-words max-w-[75ch] ${llarg && !obert ? "line-clamp-[10]" : ""}`}>{text}</p>
      {llarg && (
        <button type="button" onClick={() => setObert((o) => !o)} aria-expanded={obert} className="mt-4 min-h-[32px] text-[12px] font-medium text-text-secondary underline underline-offset-2 hover:text-text-primary">
          {obert ? "Mostra'n menys" : "Llegeix-lo sencer"}
        </button>
      )}
    </section>
  );
}

// ─── Punts ───────────────────────────────────────────────────────────────────

function Punts({ punts }: { punts: Punt[] }) {
  return <LlistaLimitada items={punts} max={20} className="space-y-6" as="ol" render={(p, i) => <PuntItem key={i} p={p} i={i} />} />;
}

function PuntItem({ p, i }: { p: Punt; i: number }) {
  const refs = useRefs();
  const [obert, setObert] = useState(false);
  const proposant = p.proposantRegidorId ? nomRegidor(refs, p.proposantRegidorId) : p.proposantGrupId ? nomGrup(refs, p.proposantGrupId) : null;
  const teDetall = !!(p.resum || p.votacio || p.posicions.length || p.acord);
  const dur = p.inici != null && p.fi != null && p.fi > p.inici ? durada(p.fi - p.inici) : null;
  return (
    <li className="rounded-small border border-border">
      <div className="flex items-start gap-6 p-8">
        <button
          type="button"
          onClick={() => setObert((o) => !o)}
          aria-expanded={obert}
          disabled={!teDetall}
          className="flex-1 min-w-0 flex items-start gap-8 text-left rounded-[6px] p-2 min-h-[32px] disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <span className="mt-[1px] min-w-[24px] h-[22px] px-4 inline-flex items-center justify-center rounded-[6px] bg-background border border-border text-[11px] font-bold tabular-nums text-text-secondary">
            {p.numero || i + 1}
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-[13px] font-semibold text-text-primary leading-snug break-words">{p.titol}</span>
            <span className="mt-4 flex flex-wrap items-center gap-4">
              {p.tipus && <TipusBadge text={TIPUS_PUNT_LABEL[p.tipus] ?? p.tipus} />}
              {p.votacio && <ResultatBadge resultat={p.votacio.resultat} unanimitat={p.votacio.unanimitat} />}
              {proposant && <span className="text-[11px] text-text-tertiary">Proposa: {proposant}</span>}
              {dur && <span className="text-[11px] text-text-tertiary">· {dur}</span>}
            </span>
          </span>
          {teDetall && <ChevronDown size={14} className={`mt-4 shrink-0 text-text-tertiary transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />}
        </button>
        <TempsLink s={p.inici} className="shrink-0 mt-2" />
      </div>
      {obert && teDetall && (
        <div className="px-12 pb-12 pt-10 space-y-12 border-t border-border">
          {p.resum && <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line break-words">{p.resum}</p>}
          {p.votacio && <VotacioDetall v={p.votacio} />}
          {p.posicions.length > 0 && <Posicions posicions={p.posicions} />}
          {p.acord && (
            <div className="rounded-small bg-emerald-50 border border-emerald-200 px-10 py-8">
              <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-emerald-800">Acord</p>
              <p className="mt-3 text-[13px] text-emerald-950 leading-relaxed whitespace-pre-line break-words">{p.acord}</p>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function VotsGrups({ vots }: { vots: Record<string, SentitVot> }) {
  const refs = useRefs();
  const entrades = Object.entries(vots).sort(([a], [b]) => {
    const ga = grupPerClau(a, refs.index);
    const gb = grupPerClau(b, refs.index);
    return (ga?.ordre ?? 999) - (gb?.ordre ?? 999);
  });
  if (!entrades.length) return null;
  return (
    <ul className="flex flex-wrap gap-4" aria-label="Vot de cada grup">
      {entrades.map(([g, s]) => (
        <li key={g}>
          <VotChip grupId={g} sentit={s} />
        </li>
      ))}
    </ul>
  );
}

function VotacioDetall({ v }: { v: NonNullable<Punt["votacio"]> }) {
  const individuals = Object.entries(v.votsIndividuals ?? {});
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-6">
        <p className={etiquetaCls}>Votació</p>
        <ResultatBadge resultat={v.resultat} unanimitat={v.unanimitat} />
        <FontVot font={v.font} />
        <TempsLink s={v.inici} className="ml-auto" />
      </div>
      <VotsGrups vots={v.vots} />
      {individuals.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold text-text-secondary">Vots que trenquen la disciplina de grup</p>
          <ul className="mt-4 space-y-4">
            {individuals.map(([r, s]) => (
              <li key={r} className="flex flex-wrap items-center gap-6">
                <RegidorRef id={r} size={20} />
                <span className={`inline-flex items-center h-[22px] px-8 rounded-pill border text-[11px] font-semibold ${SENTIT_CLS[s]}`}>{SENTIT_LABEL[s]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {v.detall && <p className="text-[12px] text-text-secondary leading-relaxed">{v.detall}</p>}
      {v.cita && <Cita text={v.cita} />}
    </div>
  );
}

const FONT_VOT_LABEL: Record<string, string> = { ACTA: "Segons l'acta", TRANSCRIPCIO: "Segons el vídeo", AMBDUES: "Acta i vídeo coincideixen" };

/** D'on surt la votació (acta oficial adjunta o transcripció) */
function FontVot({ font }: { font?: string }) {
  if (!font || !FONT_VOT_LABEL[font]) return null;
  return (
    <span className="inline-flex items-center gap-4 h-[22px] px-8 rounded-pill border border-border bg-background text-[11px] font-medium text-text-secondary">
      <FileText size={12} aria-hidden /> {FONT_VOT_LABEL[font]}
    </span>
  );
}

function Posicions({ posicions }: { posicions: Punt["posicions"] }) {
  const grups = (["DEFENSA", "CRITICA", "QUESTIONA", "NEUTRAL"] as const).map((k) => ({ k, items: posicions.filter((p) => p.postura === k) })).filter((g) => g.items.length);
  return (
    <div className="space-y-10">
      <p className={etiquetaCls}>Posicions</p>
      {grups.map(({ k, items }) => (
        <div key={k}>
          <p className={`flex items-center gap-6 text-[12px] font-semibold ${POSTURA_CLS[k].text}`}>
            <span className={`w-[8px] h-[8px] rounded-full ${POSTURA_CLS[k].dot}`} aria-hidden /> {POSTURA_LABEL[k]}
          </p>
          <ul className="mt-6 space-y-8 pl-14 border-l border-border ml-3">
            {items.map((p, i) => (
              <li key={i} className="space-y-4">
                <QuiRef regidorId={p.regidorId} grupId={p.grupId} size={20} />
                {p.arguments.length > 0 && (
                  <ul className="list-disc pl-16 space-y-2 text-[12px] text-text-primary leading-relaxed">
                    {p.arguments.map((arg, j) => (
                      <li key={j}>{arg}</li>
                    ))}
                  </ul>
                )}
                <Cita text={p.cita} inici={p.inici} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// ─── Votacions (v1 / sense punts) ────────────────────────────────────────────

function Votacions({ votacions }: { votacions: AnalisiPle["votacions"] }) {
  return (
    <LlistaLimitada
      items={votacions}
      max={15}
      className="divide-y divide-border"
      render={(v, i) => (
        <li key={i} className="py-10 first:pt-0 space-y-6">
          <div className="flex items-start gap-8">
            <p className="flex-1 min-w-0 text-[13px] font-semibold text-text-primary break-words">{v.punt}</p>
            <TempsLink s={v.inici} className="shrink-0" />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <ResultatBadge resultat={v.resultat} unanimitat={v.unanimitat} />
            <FontVot font={v.font} />
          </div>
          <VotsGrups vots={v.vots} />
        </li>
      )}
    />
  );
}

// ─── Acords, preguntes, propostes ────────────────────────────────────────────

function Acords({ acords }: { acords: AnalisiPle["acords"] }) {
  return (
    <LlistaLimitada
      items={acords}
      as="ol"
      className="space-y-8"
      render={(a, i) => (
        <li key={i} className="flex items-start gap-8">
          <span className="mt-[2px] w-[20px] h-[20px] shrink-0 inline-flex items-center justify-center rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-bold tabular-nums">{i + 1}</span>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] text-text-primary leading-relaxed break-words">{a.text}</p>
            {a.punt && <p className="mt-2 text-[11px] text-text-tertiary">Punt: {a.punt}</p>}
            {a.cita && <div className="mt-4"><Cita text={a.cita} /></div>}
          </div>
          <TempsLink s={a.inici} className="shrink-0" />
        </li>
      )}
    />
  );
}

function Preguntes({ preguntes }: { preguntes: AnalisiPle["preguntes"] }) {
  return (
    <LlistaLimitada
      items={preguntes}
      className="space-y-10"
      render={(p, i) => (
        <li key={i} className="rounded-small border border-border p-10 space-y-8">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
            {p.autorRegidorId && <RegidorRef id={p.autorRegidorId} size={20} />}
            {p.destinatariRegidorId && (
              <>
                <span className="text-[11px] text-text-tertiary">pregunta a</span>
                <RegidorRef id={p.destinatariRegidorId} size={20} />
              </>
            )}
            <TempsLink s={p.inici} className="ml-auto" />
          </div>
          <p className="text-[13px] font-medium text-text-primary leading-relaxed break-words">{p.pregunta}</p>
          {p.cita && <Cita text={p.cita} />}
          {(p.resposta || p.respostaRegidorId) && (
            <div className="rounded-small bg-background px-10 py-8 space-y-6">
              <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
                <span className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">Resposta</span>
                {p.respostaRegidorId && <RegidorRef id={p.respostaRegidorId} size={18} />}
                <TempsLink s={p.respostaInici} className="ml-auto" />
              </div>
              {p.resposta && <p className="text-[12px] text-text-primary leading-relaxed break-words">{p.resposta}</p>}
            </div>
          )}
          {p.respostaSatisfactoria === true && <Valoracio cls="bg-emerald-50 text-emerald-800 border-emerald-200" text="La resposta respon la pregunta" />}
          {p.respostaSatisfactoria === false && <Valoracio cls="bg-amber-50 text-amber-800 border-amber-200" text="La resposta no respon la pregunta" />}
          {!p.resposta && !p.respostaRegidorId && <Valoracio cls="bg-slate-100 text-slate-600 border-slate-200" text="Sense resposta al ple" />}
        </li>
      )}
    />
  );
}

function Valoracio({ cls, text }: { cls: string; text: string }) {
  return <span className={`inline-flex items-center h-[22px] px-8 rounded-pill border text-[11px] font-semibold ${cls}`}>{text}</span>;
}

function Propostes({ propostes }: { propostes: AnalisiPle["propostes"] }) {
  return (
    <LlistaLimitada
      items={propostes}
      className="space-y-10"
      render={(p, i) => (
        <li key={i} className="space-y-4">
          <div className="flex items-start gap-8">
            <p className="flex-1 min-w-0 text-[13px] font-semibold text-text-primary break-words">{p.titol}</p>
            <TempsLink s={p.inici} className="shrink-0" />
          </div>
          <div className="flex flex-wrap items-center gap-6">
            {p.tipus && <TipusBadge text={TIPUS_PUNT_LABEL[p.tipus] ?? p.tipus} />}
            <QuiRef regidorId={p.regidorId} grupId={p.grupId} size={18} />
          </div>
          {p.resum && <p className="text-[12px] text-text-secondary leading-relaxed break-words">{p.resum}</p>}
          {p.cita && <Cita text={p.cita} />}
        </li>
      )}
    />
  );
}

function Compromisos({ a }: { a: AnalisiPle }) {
  return (
    <div className="space-y-14">
      {a.compromisos.length > 0 && (
        <div>
          <p className="text-[12px] text-text-secondary leading-relaxed">
            En acceptar l&apos;anàlisi, cada compromís es registra a la pestanya Compromisos per fer-ne el seguiment.
          </p>
          <LlistaLimitada
            items={a.compromisos}
            className="mt-8 space-y-8"
            render={(c, i) => (
              <li key={i} className="rounded-small border border-border p-10 space-y-6">
                <p className="text-[13px] text-text-primary leading-relaxed break-words">{c.text}</p>
                <div className="flex flex-wrap items-center gap-6">
                  <QuiRef regidorId={c.autorRegidorId} grupId={c.grupId} size={18} />
                  {c.autorRegidorId && c.grupId && <GrupRef id={c.grupId} />}
                  <TipusBadge text={TIPUS_COMPROMIS_LABEL[c.tipus] ?? c.tipus} />
                  {c.tema && <TipusBadge text={c.tema} />}
                  {c.dataPrevista && (
                    <span className="inline-flex items-center gap-4 text-[11px] font-medium text-text-secondary">
                      <CalendarClock size={12} className="text-text-tertiary" aria-hidden /> Previst: {dataCurta(c.dataPrevista)}
                    </span>
                  )}
                </div>
                <Cita text={c.cita} inici={c.inici} />
              </li>
            )}
          />
        </div>
      )}
      {a.anuncis.length > 0 && (
        <div>
          <p className={etiquetaCls}>Anuncis</p>
          <LlistaLimitada
            items={a.anuncis}
            className="mt-6 space-y-8"
            render={(an, i) => (
              <li key={i} className="space-y-4">
                <div className="flex items-start gap-8">
                  <p className="flex-1 min-w-0 text-[13px] text-text-primary leading-relaxed break-words">{an.text}</p>
                  <TempsLink s={an.inici} className="shrink-0" />
                </div>
                <QuiRef regidorId={an.autorRegidorId} grupId={an.grupId} size={18} />
                {an.cita && <Cita text={an.cita} />}
              </li>
            )}
          />
        </div>
      )}
    </div>
  );
}

// ─── Temes ───────────────────────────────────────────────────────────────────

function Temes({ temes }: { temes: AnalisiPle["temes"] }) {
  const refs = useRefs();
  const amb = temes.map((t) => ({ ...t, s: t.segons ?? (t.inici != null && t.fi != null ? Math.max(0, t.fi - t.inici) : 0) }));
  const max = Math.max(1, ...amb.map((t) => t.s));
  const ordenats = amb.some((t) => t.s > 0) ? [...amb].sort((x, y) => y.s - x.s) : amb;
  return (
    <LlistaLimitada
      items={ordenats}
      max={12}
      className="space-y-10"
      render={(t, i) => {
        const perGrup = Object.entries(t.perGrup ?? {}).filter(([, v]) => v > 0);
        const totalGrup = perGrup.reduce((s, [, v]) => s + v, 0);
        return (
          <li key={i}>
            <div className="flex items-center gap-8">
              <p className="flex-1 min-w-0 text-[13px] font-medium text-text-primary truncate" title={t.titol}>{t.titol}</p>
              {t.s > 0 && <span className="text-[11px] tabular-nums text-text-secondary whitespace-nowrap">{durada(t.s)}</span>}
              <TempsLink s={t.inici} className="shrink-0" />
            </div>
            {t.s > 0 && (
              <div className="mt-4 h-[8px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
                {totalGrup > 0 ? (
                  <div className="h-full flex" style={{ width: `${(t.s / max) * 100}%` }}>
                    {perGrup.map(([g, v]) => (
                      <span key={g} className="h-full" style={{ width: `${(v / totalGrup) * 100}%`, backgroundColor: colorDeGrup(grupPerClau(g, refs.index)) }} />
                    ))}
                  </div>
                ) : (
                  <span className="block h-full rounded-full bg-brand/70" style={{ width: `${(t.s / max) * 100}%` }} />
                )}
              </div>
            )}
            {(t.grupDominant || perGrup.length > 0) && (
              <p className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 text-[11px] text-text-tertiary">
                {t.grupDominant && (
                  <span className="inline-flex items-center gap-4">
                    En parla més: <GrupRef id={t.grupDominant} />
                  </span>
                )}
                {totalGrup > 0 && (
                  <span className="sr-only">
                    Temps per grup: {perGrup.map(([g, v]) => `${nomGrup(refs, g)} ${durada(v)}`).join(", ")}
                  </span>
                )}
              </p>
            )}
          </li>
        );
      }}
    />
  );
}

// ─── To ──────────────────────────────────────────────────────────────────────

type To = NonNullable<AnalisiPle["to"]>;
type ToDiscurs = NonNullable<To["global"]>;

function Indicadors({ t }: { t: ToDiscurs }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-16 gap-y-10">
      <Indicador label="Sentiment" value={t.sentiment} divergent extrems={["Negatiu", "Positiu"]} />
      <Indicador label="Formalitat" value={t.formalitat} colorCls="bg-sky-500" extrems={["Col·loquial", "Formal"]} />
      <Indicador label="Confrontació" value={t.confrontacio} colorCls="bg-red-400" />
      <Indicador label="Càrrega emocional" value={t.carregaEmocional} colorCls="bg-amber-400" />
    </div>
  );
}

function ToDebat({ to }: { to: To }) {
  const refs = useRefs();
  const [regidors, setRegidors] = useState(false);
  const perGrup = Object.entries(to.perGrup ?? {});
  const perRegidor = Object.entries(to.perRegidor ?? {});
  return (
    <div className="space-y-14">
      {to.global && (
        <div className="space-y-8">
          <p className={etiquetaCls}>Global de la sessió</p>
          <Indicadors t={to.global} />
          {to.global.nota && <p className="text-[12px] text-text-secondary leading-relaxed">{to.global.nota}</p>}
        </div>
      )}
      {perGrup.length > 0 && (
        <div className="space-y-8">
          <p className={etiquetaCls}>Per grup</p>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {perGrup.map(([g, t]) => (
              <li key={g} className="rounded-small border border-border p-10 space-y-8" style={{ borderLeftWidth: 3, borderLeftColor: colorDeGrup(grupPerClau(g, refs.index)) }}>
                <GrupRef id={g} />
                <Indicadors t={t} />
                {t.nota && <p className="text-[11px] text-text-secondary leading-relaxed">{t.nota}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {perRegidor.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setRegidors((v) => !v)}
            aria-expanded={regidors}
            className="inline-flex items-center gap-6 h-[32px] px-8 -ml-8 rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background"
          >
            <ChevronDown size={13} className={`transition-transform motion-reduce:transition-none ${regidors ? "rotate-180" : ""}`} aria-hidden />
            Per regidor ({perRegidor.length})
          </button>
          {regidors && (
            <ul className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-8">
              {perRegidor.map(([r, t]) => (
                <li key={r} className="rounded-small border border-border p-10 space-y-8">
                  <RegidorRef id={r} size={20} />
                  <Indicadors t={t} />
                  {t.nota && <p className="text-[11px] text-text-secondary leading-relaxed">{t.nota}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Confrontacions i interaccions ───────────────────────────────────────────

function Confrontacions({ items }: { items: AnalisiPle["confrontacions"] }) {
  const ordenats = [...items].sort((a, b) => b.intensitat - a.intensitat);
  return (
    <LlistaLimitada
      items={ordenats}
      className="space-y-10"
      render={(c, i) => (
        <li key={i} className="space-y-4">
          <div className="flex flex-wrap items-center gap-6">
            <GrupRef id={c.grupA} />
            <Swords size={12} className="text-text-tertiary" aria-label="contra" />
            <GrupRef id={c.grupB} />
            {c.tema && <span className="text-[11px] text-text-tertiary">· {c.tema}</span>}
            <TempsLink s={c.inici} className="ml-auto" />
          </div>
          <Indicador label="Intensitat" value={c.intensitat} colorCls="bg-red-400" />
          {c.cita && <Cita text={c.cita} />}
        </li>
      )}
    />
  );
}

function Interaccions({ items }: { items: AnalisiPle["interaccions"] }) {
  return (
    <LlistaLimitada
      items={items}
      max={10}
      className="divide-y divide-border"
      render={(x, i) => (
        <li key={i} className="py-8 first:pt-0 space-y-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <RegidorRef id={x.deRegidorId} size={20} mostraGrup={false} />
            <TipusBadge text={TIPUS_INTERACCIO_LABEL[x.tipus] ?? x.tipus} />
            {(x.aRegidorId || x.aGrupId) && <span className="text-[11px] text-text-tertiary">a</span>}
            {x.aRegidorId ? <RegidorRef id={x.aRegidorId} size={20} mostraGrup={false} /> : x.aGrupId ? <GrupRef id={x.aGrupId} /> : null}
            {x.to?.confrontacio != null && (
              <span className="text-[11px] tabular-nums text-text-tertiary">· confrontació {Math.round(x.to.confrontacio * 100)} %</span>
            )}
            <TempsLink s={x.inici} className="ml-auto" />
          </div>
          {x.cita && <Cita text={x.cita} />}
        </li>
      )}
    />
  );
}

// ─── Paraules, moments i contradiccions ──────────────────────────────────────

function ParaulesClau({ items }: { items: AnalisiPle["paraulesClau"] }) {
  const refs = useRefs();
  const max = Math.max(1, ...items.map((p) => p.freq ?? 1));
  return (
    <ul className="flex flex-wrap gap-6" aria-label="Paraules clau">
      {items.map((p, i) => {
        const pes = (p.freq ?? 1) / max;
        const top = Object.entries(p.perGrup ?? {}).sort((a, b) => b[1] - a[1]);
        const desglos = top.map(([g, n]) => `${nomGrup(refs, g)}: ${n}`).join(", ");
        return (
          <li
            key={i}
            title={desglos || undefined}
            className="inline-flex items-center gap-5 h-[28px] px-10 rounded-pill border border-border bg-background text-text-primary"
            style={{ fontSize: 11 + Math.round(pes * 4), fontWeight: pes > 0.6 ? 600 : 500 }}
          >
            {top[0] && <span className="w-[7px] h-[7px] rounded-[2px] shrink-0" style={{ backgroundColor: colorDeGrup(grupPerClau(top[0][0], refs.index)) }} aria-hidden />}
            {p.terme}
            {p.freq != null && <span className="text-[10px] font-semibold tabular-nums text-text-tertiary">{p.freq}</span>}
            {desglos && <span className="sr-only">({desglos})</span>}
          </li>
        );
      })}
    </ul>
  );
}

function MomentsClau({ items }: { items: AnalisiPle["momentsClau"] }) {
  const ordenats = [...items].sort((a, b) => a.inici - b.inici);
  return (
    <ol className="relative space-y-10 pl-16 before:absolute before:left-[5px] before:top-4 before:bottom-4 before:w-[2px] before:bg-border">
      {ordenats.map((m, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-16 top-[6px] w-[12px] h-[12px] rounded-full bg-surface border-2 border-brand" aria-hidden />
          <div className="flex items-start gap-8">
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold text-text-primary break-words">{m.titol}</p>
              {m.descripcio && <p className="mt-2 text-[12px] text-text-secondary leading-relaxed break-words">{m.descripcio}</p>}
            </div>
            <TempsLink s={m.inici} className="shrink-0" />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Contradiccions({ items }: { items: AnalisiPle["contradiccions"] }) {
  return (
    <LlistaLimitada
      items={items}
      className="space-y-10"
      render={(c, i) => (
        <li key={i} className="rounded-small border border-border p-10 space-y-8">
          <QuiRef regidorId={c.regidorId} grupId={c.grupId} size={20} />
          <p className="text-[13px] text-text-primary leading-relaxed break-words">{c.descripcio}</p>
          {(c.cita1 || c.inici1 != null || c.cita2 || c.inici2 != null) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
              <div className="rounded-small bg-background px-8 py-6 space-y-4">
                <p className="flex items-center gap-4 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
                  <Timer size={11} aria-hidden /> Primer
                </p>
                <Cita text={c.cita1} inici={c.inici1} />
              </div>
              <div className="rounded-small bg-background px-8 py-6 space-y-4">
                <p className="flex items-center gap-4 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
                  <Timer size={11} aria-hidden /> Després
                </p>
                <Cita text={c.cita2} inici={c.inici2} />
              </div>
            </div>
          )}
        </li>
      )}
    />
  );
}

// ─── Comparació amb l'anàlisi vigent (quarantena) ────────────────────────────

function clauPunt(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 80);
}

/** Resum de les diferències entre l'anàlisi proposada i la vigent. */
export function NovetatsAnalisi({ nova, vigent }: { nova: AnalisiPle; vigent: AnalisiPle }) {
  const claus = ["punts", "votacions", "acords", "temes", "preguntes", "propostes", "compromisos", "anuncis", "confrontacions", "momentsClau", "contradiccions"] as const;
  const recompte = claus
    .map((k) => ({ k, abans: (vigent[k] as unknown[]).length, ara: (nova[k] as unknown[]).length }))
    .filter((r) => r.abans || r.ara);

  const canvisVot = useMemo(() => {
    const vots = (a: AnalisiPle) => {
      const m = new Map<string, { titol: string; resultat: string; vots: Record<string, SentitVot> }>();
      for (const p of a.punts) if (p.votacio) m.set(clauPunt(p.titol), { titol: p.titol, resultat: p.votacio.resultat, vots: p.votacio.vots });
      for (const v of a.votacions) if (!m.has(clauPunt(v.punt))) m.set(clauPunt(v.punt), { titol: v.punt, resultat: v.resultat, vots: v.vots });
      return m;
    };
    const va = vots(vigent);
    const vn = vots(nova);
    const out: Array<{ titol: string; tipus: "nou" | "canviat"; abans?: string; ara: string }> = [];
    vn.forEach((v, k) => {
      const ant = va.get(k);
      if (!ant) out.push({ titol: v.titol, tipus: "nou", ara: v.resultat });
      else if (ant.resultat !== v.resultat || JSON.stringify(ant.vots) !== JSON.stringify(v.vots)) out.push({ titol: v.titol, tipus: "canviat", abans: ant.resultat, ara: v.resultat });
    });
    return out;
  }, [nova, vigent]);

  const compromisosNous = useMemo(() => {
    const ant = new Set(vigent.compromisos.map((c) => clauPunt(c.text)));
    return nova.compromisos.filter((c) => !ant.has(clauPunt(c.text)));
  }, [nova, vigent]);

  return (
    <div className="space-y-14">
      <div>
        <p className={etiquetaCls}>Elements</p>
        <ul className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-6">
          {recompte.map((r) => {
            const d = r.ara - r.abans;
            return (
              <li key={r.k} className="rounded-small border border-border bg-surface px-10 py-6">
                <p className="text-[11px] text-text-secondary first-letter:uppercase">{plural(r.ara, r.k).replace(/^\d+ /, "")}</p>
                <p className="text-[13px] font-semibold tabular-nums text-text-primary">
                  {r.abans} → {r.ara}
                  {d !== 0 && <span className={`ml-6 text-[11px] ${d > 0 ? "text-emerald-700" : "text-red-700"}`}>{d > 0 ? `+${d}` : d}</span>}
                </p>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        <div className="rounded-small border border-border bg-background/60 p-10">
          <p className={etiquetaCls}>Resum vigent</p>
          <p className="mt-6 text-[12px] text-text-secondary leading-relaxed whitespace-pre-line line-clamp-[12] break-words">{vigent.resum || "—"}</p>
        </div>
        <div className="rounded-small border border-brand/30 bg-brand-light/40 p-10">
          <p className={`${etiquetaCls} !text-brand`}>Resum proposat</p>
          <p className="mt-6 text-[12px] text-text-primary leading-relaxed whitespace-pre-line line-clamp-[12] break-words">{nova.resum || "—"}</p>
        </div>
      </div>

      <div>
        <p className={etiquetaCls}>Votacions noves o diferents</p>
        {canvisVot.length === 0 ? (
          <p className="mt-6 text-[12px] text-text-secondary">Cap diferència en les votacions.</p>
        ) : (
          <ul className="mt-6 space-y-6">
            {canvisVot.map((c, i) => (
              <li key={i} className="flex flex-wrap items-center gap-6 text-[12px]">
                <span className={`inline-flex items-center h-[20px] px-6 rounded-pill text-[10px] font-bold uppercase tracking-[0.6px] ${c.tipus === "nou" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                  {c.tipus === "nou" ? "Nova" : "Canvia"}
                </span>
                <span className="font-medium text-text-primary min-w-0 break-words">{c.titol}</span>
                <span className="text-text-tertiary">
                  {c.abans && c.abans !== c.ara ? `${resultatText(c.abans)} → ` : ""}
                  {resultatText(c.ara)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {compromisosNous.length > 0 && (
        <div>
          <p className={etiquetaCls}>Compromisos nous</p>
          <ul className="mt-6 space-y-4 list-disc pl-16 text-[12px] text-text-primary">
            {compromisosNous.map((c, i) => (
              <li key={i}>{c.text}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function resultatText(r: string): string {
  return { APROVAT: "aprovat", REBUTJAT: "rebutjat", RETIRAT: "retirat", AJORNAT: "ajornat", ALTRE: "altre" }[r] ?? r;
}
