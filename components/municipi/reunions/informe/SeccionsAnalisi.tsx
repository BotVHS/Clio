"use client";

/**
 * Seccions «d'anàlisi» de les conclusions d'una reunió: posició de cada
 * participant (MatriuPosicions), per blocs, to de la conversa, paraules clau,
 * temps de paraula (xifres de Clio), moments clau i les dues seccions
 * confidencials: perfil i estil, i contradiccions (amb «Verificat per l'equip»).
 */

import { useMemo, useState } from "react";
import { Activity, Clock, ExternalLink, Fingerprint, Flag, Grid3x3, MessageSquareQuote, Scale, Tags, UsersRound } from "lucide-react";
import {
  POSTURA_LABEL,
  TIPUS_DISCREPANCIA_LABEL,
  TIPUS_MOMENT_LABEL,
  TO_REUNIO_LABEL,
  type ConclusionsReunio,
  type POSTURA,
  type QuiReunio,
  type TIPUS_MOMENT,
  type TO_REUNIO,
} from "@/lib/municipi-reunions-ia";
import type { EstadistiquesReunio, GrupParlants } from "@/lib/municipi-reunions";
import { ESTIL_COMUNICATIU, ESTIL_LABEL } from "@/lib/municipi-regidor-perfil";
import { COLOR_TO_INTERVENCIO, TO_INTERVENCIO_LABEL } from "@/lib/municipi-conclusions";
import { CLASSES_COLOR, type ColorUI } from "@/lib/municipi-preparacio";
import { BarraConfianca, Bloc, Desplegable, Nivell, Segmentat, Vinyetes, Xip } from "@/components/municipi/preparacio/ui";
import { ACCENT_GRAVETAT, Targeta } from "@/components/municipi/preparacio/informe/comu";
import { Linia } from "@/components/municipi/conclusions/informe/comu";
import {
  AccioSeguimentXip,
  BlocXip,
  COLOR_POSTURA,
  Caixa,
  CitaReunio,
  ETIQUETA,
  FontsLlista,
  Mesura01,
  Mesura100,
  QuiXip,
  Seccio,
  SeccioConfidencial,
  TempsXip,
  colorParticipant,
  fmtDataReunio,
  fmtDurada,
  fmtPct,
  fmtTemps,
  plural,
  resolQui,
  useCtxInformeReunio,
  type CtxInformeReunio,
  type QuiResolt,
} from "./comu";

type C = ConclusionsReunio;
type ParticipantC = C["participants"][number];
type Postura = (typeof POSTURA)[number];

export const PREFIX_CONCL = "concl-";
export const idConcl = (clau: string) => `${PREFIX_CONCL}${clau}`;

// ─── Colors ──────────────────────────────────────────────────────────────────

export const COLOR_TO_REUNIO: Record<(typeof TO_REUNIO)[number], ColorUI> = {
  CORDIAL: "emerald",
  CONSTRUCTIU: "sky",
  TECNIC: "slate",
  FORMAL: "indigo",
  TENS: "amber",
  HOSTIL: "rose",
  EVASIU: "orange",
  CANVIANT: "violet",
};

const COLOR_MOMENT: Record<(typeof TIPUS_MOMENT)[number], ColorUI> = {
  TENSIO: "amber",
  ACOSTAMENT: "emerald",
  ATAC: "rose",
  CONCESSIO: "sky",
  EVASIO: "orange",
  ANUNCI: "indigo",
  SORPRESA: "violet",
  ACORD: "emerald",
  RUPTURA: "rose",
};

const LLETRA_POSTURA: Record<Postura, string> = { A_FAVOR: "A", EN_CONTRA: "C", AMBIGUA: "Am", CANVIANT: "Ca", CONDICIONADA: "Co", NO_ES_POSICIONA: "–" };

const SENSE_BLOC = "_sense";

function quiDeParticipant(p: ParticipantC): QuiReunio & { bandol?: ParticipantC["bandol"] } {
  return { participantId: p.participantId, regidorId: p.regidorId, grupParlantsId: p.grupParlantsId, nom: p.nom, bandol: p.bandol };
}

function clauBloc(r: QuiResolt | null): string {
  return r?.grup?.id ?? SENSE_BLOC;
}

/** Agrupa per bloc respectant l'ordre dels blocs de la reunió */
function perBloc<T>(ctx: CtxInformeReunio, items: T[], resol: (x: T) => QuiResolt | null): Array<{ grup: GrupParlants | null; items: T[] }> {
  const m = new Map<string, T[]>();
  for (const x of items) {
    const k = clauBloc(resol(x));
    m.set(k, [...(m.get(k) ?? []), x]);
  }
  const ordre = Array.from(ctx.grups.values()).sort((a, b) => a.ordre - b.ordre);
  const out: Array<{ grup: GrupParlants | null; items: T[] }> = [];
  for (const g of ordre) if (m.has(g.id)) out.push({ grup: g, items: m.get(g.id)! });
  if (m.has(SENSE_BLOC)) out.push({ grup: null, items: m.get(SENSE_BLOC)! });
  return out;
}

export function PosturaXip({ postura, compacte = false, title }: { postura: Postura; compacte?: boolean; title?: string }) {
  const c = CLASSES_COLOR[COLOR_POSTURA[postura]];
  if (compacte) {
    return (
      <span
        title={title ?? POSTURA_LABEL[postura]}
        className={`inline-flex items-center justify-center min-w-[28px] h-[24px] px-4 rounded-small border text-[11px] font-bold ${c.chip}`}
      >
        <span aria-hidden>{LLETRA_POSTURA[postura]}</span>
        <span className="sr-only">{POSTURA_LABEL[postura]}</span>
      </span>
    );
  }
  return (
    <Xip color={COLOR_POSTURA[postura]} size="xs" title={title}>
      {POSTURA_LABEL[postura]}
    </Xip>
  );
}

// ─── Posició de cada participant ─────────────────────────────────────────────

interface ColumnaTema {
  clau: string;
  titol: string;
}

function columnesTemes(c: C): ColumnaTema[] {
  const cols = new Map<string, ColumnaTema>();
  for (const t of c.temes) if (t.temaId) cols.set(`id:${t.temaId}`, { clau: `id:${t.temaId}`, titol: t.titol });
  const usades = new Set<string>();
  for (const p of c.participants) {
    for (const x of p.posicions) {
      const k = clauTema(x);
      usades.add(k);
      if (!cols.has(k)) cols.set(k, { clau: k, titol: x.tema ?? "Tema" });
    }
  }
  return Array.from(cols.values()).filter((x) => usades.has(x.clau));
}

const clauTema = (x: { temaId?: string; tema?: string }) => (x.temaId ? `id:${x.temaId}` : `t:${(x.tema ?? "").trim().toLowerCase()}`);

export function SeccioPosicions({ c }: { c: C }) {
  const ctx = useCtxInformeReunio();
  const [vista, setVista] = useState<"persona" | "bloc">("persona");
  const participants = c.participants.filter((p) => p.posicions.length || p.resum || p.citesDestacades.length);
  const cols = useMemo(() => columnesTemes(c), [c]);
  const ambPosicions = participants.filter((p) => p.posicions.length);
  const grups = perBloc(ctx, ambPosicions, (p) => resolQui(ctx, quiDeParticipant(p)));
  const posturesUsades = Array.from(new Set(ambPosicions.flatMap((p) => p.posicions.map((x) => x.postura))));

  return (
    <Seccio
      id={idConcl("posicions")}
      titol="Posició de cada participant"
      icon={<Grid3x3 size={14} />}
      n={participants.length}
      dreta={
        ambPosicions.length > 0 && cols.length > 0 && ctx.grups.size > 0 ? (
          <Segmentat
            label="Vista de la matriu"
            valor={vista}
            onChange={setVista}
            opcions={[
              { id: "persona", label: "Per persona" },
              { id: "bloc", label: "Per bloc" },
            ]}
          />
        ) : undefined
      }
    >
      {ambPosicions.length > 0 && cols.length > 0 && (
        <>
          <ul className="flex flex-wrap gap-x-12 gap-y-4 mb-10 text-[11px] text-text-secondary" aria-label="Llegenda">
            {posturesUsades.map((p) => (
              <li key={p} className="inline-flex items-center gap-4">
                <PosturaXip postura={p} compacte /> {POSTURA_LABEL[p]}
              </li>
            ))}
          </ul>
          <div className="hidden md:block overflow-x-auto rounded-small border border-border mb-12">
            <table className="w-full text-left text-[12px]">
              <caption className="sr-only">Matriu de posicions: participants per tema</caption>
              <thead className="bg-background">
                <tr>
                  <th scope="col" className={`${ETIQUETA} px-10 py-8 min-w-[180px]`}>
                    {vista === "persona" ? "Participant" : "Bloc"}
                  </th>
                  {cols.map((t) => (
                    <th key={t.clau} scope="col" className="px-6 py-8 text-[11px] font-semibold text-text-secondary align-bottom min-w-[84px] max-w-[160px]">
                      <span className="line-clamp-3">{t.titol}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              {vista === "persona" ? (
                grups.map((g) => (
                  <tbody key={g.grup?.id ?? SENSE_BLOC} className="border-t border-border">
                    {ctx.grups.size > 0 && (
                      <tr className="bg-background/60">
                        <th scope="colgroup" colSpan={cols.length + 1} className="px-10 py-4 text-left">
                          {g.grup ? <BlocXip grup={g.grup} /> : <span className="text-[11px] font-semibold text-text-secondary">Sense bloc</span>}
                        </th>
                      </tr>
                    )}
                    {g.items.map((p, i) => (
                      <tr key={p.participantId ?? i} className="border-t border-border">
                        <th scope="row" className="px-10 py-6 font-normal">
                          <QuiXip qui={quiDeParticipant(p)} ambBloc={false} />
                        </th>
                        {cols.map((t) => {
                          const x = p.posicions.find((y) => clauTema(y) === t.clau);
                          return (
                            <td key={t.clau} className="px-6 py-6 text-center">
                              {x ? (
                                <PosturaXip postura={x.postura} compacte title={`${POSTURA_LABEL[x.postura]}: ${x.resum}${x.cita ? `\n«${x.cita}»` : ""}`} />
                              ) : (
                                <span className="text-text-tertiary" aria-label="Sense dades">
                                  ·
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                ))
              ) : (
                <tbody>
                  {grups.map((g) => (
                    <tr key={g.grup?.id ?? SENSE_BLOC} className="border-t border-border">
                      <th scope="row" className="px-10 py-6">
                        {g.grup ? <BlocXip grup={g.grup} /> : <span className="text-[11px] font-semibold text-text-secondary">Sense bloc</span>}
                      </th>
                      {cols.map((t) => {
                        const compte = new Map<Postura, number>();
                        for (const p of g.items) {
                          const x = p.posicions.find((y) => clauTema(y) === t.clau);
                          if (x) compte.set(x.postura, (compte.get(x.postura) ?? 0) + 1);
                        }
                        return (
                          <td key={t.clau} className="px-6 py-6 text-center">
                            {compte.size ? (
                              <span className="inline-flex flex-wrap justify-center gap-2">
                                {Array.from(compte.entries()).map(([po, n]) => (
                                  <span key={po} className="inline-flex items-center gap-1">
                                    <PosturaXip postura={po} compacte />
                                    {n > 1 && <span className="text-[10px] font-bold text-text-secondary">×{n}</span>}
                                  </span>
                                ))}
                              </span>
                            ) : (
                              <span className="text-text-tertiary" aria-label="Sense dades">
                                ·
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
          </div>
        </>
      )}

      {/* Mòbil: targetes; escriptori: detall plegat */}
      <div className="md:hidden">
        <TargetesParticipants participants={participants} cols={cols} />
      </div>
      <div className="hidden md:block">
        {ambPosicions.length > 0 && cols.length > 0 ? (
          <Desplegable titol={`Detall per participant (${participants.length})`}>
            <TargetesParticipants participants={participants} cols={cols} />
          </Desplegable>
        ) : (
          <TargetesParticipants participants={participants} cols={cols} />
        )}
      </div>
    </Seccio>
  );
}

function TargetesParticipants({ participants, cols }: { participants: ParticipantC[]; cols: ColumnaTema[] }) {
  const titol = (x: { temaId?: string; tema?: string }) => cols.find((c) => c.clau === clauTema(x))?.titol ?? x.tema ?? "Tema";
  return (
    <ul className="space-y-10">
      {participants.map((p, i) => (
        <li key={p.participantId ?? i}>
          <Targeta>
            <div className="flex flex-wrap items-center gap-6 mb-6">
              <QuiXip qui={quiDeParticipant(p)} size={28} className="mr-auto" />
              {p.rolALaReunio && <span className="text-[11px] text-text-secondary">{p.rolALaReunio}</span>}
            </div>
            {p.resum && <p className="text-[13px] text-text-primary leading-relaxed">{p.resum}</p>}
            {p.posicions.length > 0 && (
              <ul className="mt-8 divide-y divide-border rounded-small border border-border">
                {p.posicions.map((x, j) => (
                  <li key={j} className="px-10 py-8 min-w-0">
                    <div className="flex flex-wrap items-center gap-6">
                      <span className="text-[12px] font-semibold text-text-primary mr-auto min-w-0">{titol(x)}</span>
                      <PosturaXip postura={x.postura} />
                      <TempsXip segons={x.inici} />
                    </div>
                    <p className="text-[12px] text-text-secondary leading-relaxed mt-3">{x.resum}</p>
                    {x.cita && <p className="mt-4 border-l-2 border-slate-300 pl-8 text-[12px] italic text-text-primary leading-relaxed">«{x.cita}»</p>}
                  </li>
                ))}
              </ul>
            )}
            {p.citesDestacades.length > 0 && (
              <Bloc titol="Cites destacades" className="mt-10">
                <div className="space-y-6">
                  {p.citesDestacades.map((ci, j) => (
                    <CitaReunio key={j} text={ci.text} inici={ci.inici} nota={ci.perQue ? <span className="text-text-secondary">{ci.perQue}</span> : null} />
                  ))}
                </div>
              </Bloc>
            )}
          </Targeta>
        </li>
      ))}
    </ul>
  );
}

// ─── Per blocs ───────────────────────────────────────────────────────────────

const COHESIO_LABEL = { ALTA: "Cohesió alta", MITJANA: "Cohesió mitjana", BAIXA: "Cohesió baixa" } as const;
const COHESIO_COLOR = { ALTA: "emerald", MITJANA: "amber", BAIXA: "rose" } as const;

export function SeccioGrups({ c, estadistiques }: { c: C; estadistiques: EstadistiquesReunio | null }) {
  const ctx = useCtxInformeReunio();
  const comp = new Map(c.compromisos.map((x) => [x.id, x]));
  return (
    <Seccio id={idConcl("grups")} titol="Per blocs" icon={<UsersRound size={14} />} n={c.grups.length}>
      <ul className="grid gap-10 lg:grid-cols-2">
        {c.grups.map((g, i) => {
          const grup = g.grupParlantsId ? ctx.grups.get(g.grupParlantsId) ?? null : null;
          const temps = g.grupParlantsId ? estadistiques?.perGrup.find((x) => x.grupParlantsId === g.grupParlantsId) : undefined;
          return (
            <li key={g.grupParlantsId ?? i} className="min-w-0">
              <article className="h-full rounded-small border border-border bg-surface p-12 sm:p-14 border-l-[3px] min-w-0" style={{ borderLeftColor: grup?.color ?? "#cbd5e1" }}>
                <div className="flex flex-wrap items-center gap-6 mb-6">
                  <h4 className="text-[14px] font-semibold text-text-primary mr-auto inline-flex items-center gap-6">
                    {grup && <span className="w-[10px] h-[10px] rounded-[2px]" style={{ backgroundColor: grup.color }} aria-hidden />}
                    {grup?.nom ?? g.nom ?? "Bloc"}
                  </h4>
                  {g.cohesio && (
                    <Xip color={COHESIO_COLOR[g.cohesio]} size="xs">
                      {COHESIO_LABEL[g.cohesio]}
                    </Xip>
                  )}
                  {temps && <span className="text-[11px] font-semibold text-text-secondary tabular-nums">{fmtPct(temps.pct)} del temps</span>}
                </div>
                {g.posicioComuna && <p className="text-[13px] text-text-primary leading-relaxed">{g.posicioComuna}</p>}
                <div className="space-y-4 mt-6">
                  <Linia etiqueta="Estratègia">{g.estrategia}</Linia>
                  <Linia etiqueta="Resultat">{g.resultat}</Linia>
                </div>
                {g.discrepanciesInternes.length > 0 && (
                  <Bloc titol="Discrepàncies internes" className="mt-8">
                    <Vinyetes items={g.discrepanciesInternes} className="!text-[12px]" />
                  </Bloc>
                )}
                {g.compromisosIds.length > 0 && (
                  <Bloc titol="Compromisos del bloc" className="mt-8">
                    <ul className="space-y-3">
                      {g.compromisosIds.map((id) => (
                        <li key={id}>
                          <a
                            href={`#${idConcl(`comp-${id}`)}`}
                            className="inline-flex items-start gap-6 text-[12px] text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-small"
                          >
                            <span className="font-bold tabular-nums shrink-0">{id}</span>
                            <span className="line-clamp-2 text-text-primary">{comp.get(id)?.text}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </Bloc>
                )}
              </article>
            </li>
          );
        })}
      </ul>
    </Seccio>
  );
}

// ─── To de la conversa ───────────────────────────────────────────────────────

export function SeccioTo({ to, durada }: { to: NonNullable<C["to"]>; durada: number | null }) {
  const ctx = useCtxInformeReunio();
  const ind = to.indicadors;
  const evol = [...to.evolucio].sort((a, b) => a.inici - b.inici);
  const fi = durada ?? (evol.length ? evol[evol.length - 1].inici * 1.1 + 60 : 0);
  return (
    <Seccio id={idConcl("to")} titol="To de la conversa" icon={<Activity size={14} />}>
      <div className="space-y-14">
        <div className="flex flex-wrap items-center gap-8">
          <span className="text-[12px] text-text-secondary">To general</span>
          <Xip color={COLOR_TO_REUNIO[to.general]} size="md">
            {TO_REUNIO_LABEL[to.general]}
          </Xip>
        </div>
        {to.descripcio && <p className="text-[13px] text-text-primary leading-relaxed">{to.descripcio}</p>}

        {ind && Object.values(ind).some((v) => v != null) && (
          <Bloc titol="Indicadors">
            <div className="space-y-8 max-w-[560px]">
              <Mesura01 label="Cordialitat" valor={ind.cordialitat} />
              <Mesura01 label="Tensió" valor={ind.tensio} invers />
              <Mesura01 label="Formalitat" valor={ind.formalitat} />
              <Mesura01 label="Franquesa" valor={ind.franquesa} />
            </div>
          </Bloc>
        )}

        {to.perGrup.length > 0 && (
          <Bloc titol="Per bloc">
            <ul className="grid gap-8 sm:grid-cols-2">
              {to.perGrup.map((g, i) => {
                const grup = g.grupParlantsId ? ctx.grups.get(g.grupParlantsId) ?? null : null;
                return (
                  <li key={i} className="rounded-small border border-border border-l-[3px] px-10 py-8 min-w-0" style={{ borderLeftColor: grup?.color ?? "#cbd5e1" }}>
                    <div className="flex flex-wrap items-center gap-6">
                      {grup ? <BlocXip grup={grup} className="mr-auto !text-[12px] !text-text-primary" /> : <span className="text-[12px] font-semibold mr-auto">{g.nom ?? "Bloc"}</span>}
                      <Xip color={COLOR_TO_REUNIO[g.to]} size="xs">
                        {TO_REUNIO_LABEL[g.to]}
                      </Xip>
                    </div>
                    {g.descripcio && <p className="text-[12px] text-text-secondary leading-relaxed mt-4">{g.descripcio}</p>}
                  </li>
                );
              })}
            </ul>
          </Bloc>
        )}

        {evol.length > 0 && (
          <Bloc titol="Evolució">
            {fi > 0 && (
              <div className="mb-10">
                <div className="relative h-[14px] rounded-pill overflow-hidden bg-slate-100" role="img" aria-label={`Evolució del to: ${evol.map((e) => `${fmtTemps(e.inici)} ${TO_REUNIO_LABEL[e.to].toLowerCase()}`).join(", ")}`}>
                  {evol.map((e, i) => {
                    const fins = i + 1 < evol.length ? evol[i + 1].inici : fi;
                    return (
                      <span
                        key={i}
                        className={`absolute inset-y-0 ${CLASSES_COLOR[COLOR_TO_REUNIO[e.to]].dot}`}
                        style={{ left: `${(e.inici / fi) * 100}%`, width: `${Math.max(0.5, ((fins - e.inici) / fi) * 100)}%` }}
                        title={`${fmtTemps(e.inici)} · ${TO_REUNIO_LABEL[e.to]}`}
                      />
                    );
                  })}
                </div>
                <p className="flex justify-between text-[10px] text-text-secondary mt-2 tabular-nums" aria-hidden>
                  <span>00:00</span>
                  <span>{fmtTemps(fi)}</span>
                </p>
              </div>
            )}
            <ol className="relative ml-4 border-l-2 border-border space-y-8">
              {evol.map((e, i) => (
                <li key={i} className="relative pl-14">
                  <span className={`absolute -left-[6px] top-[5px] w-[10px] h-[10px] rounded-full ${CLASSES_COLOR[COLOR_TO_REUNIO[e.to]].dot}`} aria-hidden />
                  <div className="flex flex-wrap items-center gap-6">
                    <TempsXip segons={e.inici} />
                    <Xip color={COLOR_TO_REUNIO[e.to]} size="xs">
                      {TO_REUNIO_LABEL[e.to]}
                    </Xip>
                  </div>
                  {e.desencadenant && <p className="text-[12px] text-text-secondary leading-relaxed mt-3">{e.desencadenant}</p>}
                </li>
              ))}
            </ol>
          </Bloc>
        )}
        {to.momentsClau.length > 0 && (
          <p className="text-[12px] text-text-secondary">
            <a href={`#${idConcl("moments")}`} className="font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-small">
              {plural(to.momentsClau.length, "moment clau", "moments clau")} →
            </a>
          </p>
        )}
      </div>
    </Seccio>
  );
}

// ─── Moments clau ────────────────────────────────────────────────────────────

export function SeccioMoments({ items }: { items: NonNullable<C["to"]>["momentsClau"] }) {
  const ordenats = [...items].sort((a, b) => (a.inici ?? Number.MAX_SAFE_INTEGER) - (b.inici ?? Number.MAX_SAFE_INTEGER));
  return (
    <Seccio id={idConcl("moments")} titol="Moments clau" icon={<Flag size={14} />} n={items.length}>
      <ol className="relative ml-4 border-l-2 border-border space-y-12">
        {ordenats.map((m, i) => (
          <li key={i} className="relative pl-16">
            <span className={`absolute -left-[7px] top-[4px] w-[12px] h-[12px] rounded-full border-2 border-surface ${CLASSES_COLOR[COLOR_MOMENT[m.tipus]].dot}`} aria-hidden />
            <div className="flex flex-wrap items-center gap-6 mb-3">
              <TempsXip segons={m.inici} />
              <Xip color={COLOR_MOMENT[m.tipus]} size="xs">
                {TIPUS_MOMENT_LABEL[m.tipus]}
              </Xip>
              {m.qui.map((q, j) => (
                <QuiXip key={j} qui={q} size={18} ambBloc={false} />
              ))}
            </div>
            <p className="text-[13px] text-text-primary leading-relaxed">{m.descripcio}</p>
            {m.cita && <p className="mt-4 border-l-2 border-slate-300 pl-8 text-[12px] italic text-text-primary leading-relaxed">«{m.cita}»</p>}
          </li>
        ))}
      </ol>
    </Seccio>
  );
}

// ─── Paraules i expressions clau ─────────────────────────────────────────────

export function SeccioParaules({ c }: { c: C }) {
  const ctx = useCtxInformeReunio();
  const paraules = [...c.paraulesClau].sort((a, b) => (b.vegades ?? 0) - (a.vegades ?? 0));
  const max = Math.max(1, ...paraules.map((p) => p.vegades ?? 0));
  const ambDetall = paraules.filter((p) => p.context || p.significat);
  return (
    <Seccio id={idConcl("paraules")} titol="Paraules clau" icon={<Tags size={14} />} n={paraules.length + c.expressionsClau.length}>
      <div className="space-y-14">
        {paraules.length > 0 && (
          <ul className="flex flex-wrap items-baseline gap-x-10 gap-y-6" aria-label="Paraules clau, de més a menys freqüent">
            {paraules.map((p, i) => {
              const mida = p.vegades ? 11 + Math.round((p.vegades / max) * 5) : 12;
              const bloc = p.qui.map((q) => resolQui(ctx, q)?.grup).find(Boolean) ?? null;
              return (
                <li key={i} className="inline-flex items-center gap-4 rounded-pill border border-border bg-background/60 px-8 py-[2px]" title={p.significat ?? p.context}>
                  {bloc && <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: bloc.color }} aria-hidden />}
                  <span className="font-semibold text-text-primary" style={{ fontSize: mida }}>
                    {p.terme}
                  </span>
                  {p.vegades != null && (
                    <span className="text-[10px] font-bold text-text-secondary tabular-nums">
                      ×{p.vegades}
                      <span className="sr-only"> vegades{bloc ? `, sobretot ${bloc.nom}` : ""}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {ambDetall.length > 0 && (
          <Desplegable titol={`Què volen dir (${ambDetall.length})`}>
            <ul className="space-y-8">
              {ambDetall.map((p, i) => (
                <li key={i} className="text-[12px] leading-relaxed">
                  <p className="flex flex-wrap items-center gap-6">
                    <span className="font-semibold text-text-primary">{p.terme}</span>
                    {p.qui.map((q, j) => (
                      <QuiXip key={j} qui={q} size={16} ambBloc={false} />
                    ))}
                  </p>
                  {p.significat && <p className="text-text-primary mt-2">{p.significat}</p>}
                  {p.context && <p className="text-text-secondary mt-1">{p.context}</p>}
                </li>
              ))}
            </ul>
          </Desplegable>
        )}
        {c.expressionsClau.length > 0 && (
          <Bloc titol="Expressions clau">
            <ul className="grid gap-8 sm:grid-cols-2">
              {c.expressionsClau.map((e, i) => (
                <li key={i} className="rounded-small border border-border px-10 py-8 min-w-0">
                  <p className="text-[13px] italic text-text-primary leading-relaxed">
                    <MessageSquareQuote size={12} className="inline -mt-2 mr-4 text-text-tertiary" aria-hidden />
                    «{e.expressio}»
                  </p>
                  <div className="flex flex-wrap items-center gap-6 mt-4">
                    <QuiXip qui={e.qui} size={18} ambBloc={false} />
                    <TempsXip segons={e.inici} />
                  </div>
                  {e.interpretacio && <p className="text-[12px] text-text-secondary leading-relaxed mt-4">{e.interpretacio}</p>}
                </li>
              ))}
            </ul>
          </Bloc>
        )}
      </div>
    </Seccio>
  );
}

// ─── Temps de paraula (xifres de Clio) ───────────────────────────────────────

export function Barra100Blocs({ e, alt = 12 }: { e: EstadistiquesReunio; alt?: number }) {
  const ctx = useCtxInformeReunio();
  const total = e.segonsParlats || 1;
  const trams = [
    ...e.perGrup.map((g) => {
      const grup = ctx.grups.get(g.grupParlantsId);
      return { clau: g.grupParlantsId, nom: grup?.nom ?? "Bloc", color: grup?.color ?? "#94a3b8", segons: g.segons };
    }),
  ];
  const assignat = trams.reduce((s, t) => s + t.segons, 0);
  const resta = Math.max(0, e.segonsParlats - assignat);
  if (resta > 0) trams.push({ clau: "_resta", nom: e.noIdentificat.segons >= resta ? "Sense identificar" : "Sense bloc", color: "#cbd5e1", segons: resta });
  const visibles = trams.filter((t) => t.segons > 0);
  if (!visibles.length) return null;
  const pct = (s: number) => (s / total) * 100;
  return (
    <div className="min-w-0">
      <div
        className="flex rounded-full overflow-hidden bg-slate-100"
        style={{ height: alt }}
        role="img"
        aria-label={`Temps de paraula per bloc: ${visibles.map((t) => `${t.nom} ${fmtPct(Math.round(pct(t.segons) * 10) / 10)}`).join(", ")}`}
      >
        {visibles.map((t) => (
          <span key={t.clau} style={{ width: `${pct(t.segons)}%`, backgroundColor: t.color }} className="transition-all motion-reduce:transition-none" />
        ))}
      </div>
      <ul className="mt-6 flex flex-wrap gap-x-12 gap-y-4 text-[12px]" aria-hidden>
        {visibles.map((t) => (
          <li key={t.clau} className="inline-flex items-center gap-5 text-text-secondary">
            <span className="w-[9px] h-[9px] rounded-[2px]" style={{ backgroundColor: t.color }} />
            {t.nom} <span className="font-bold text-text-primary tabular-nums">{fmtPct(Math.round(pct(t.segons) * 10) / 10)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SeccioTemps({ estadistiques: e, observacions }: { estadistiques: EstadistiquesReunio | null; observacions: string | undefined }) {
  const ctx = useCtxInformeReunio();
  const [color, setColor] = useState<"persona" | "bloc">("persona");
  const max = e ? Math.max(1, ...e.perParticipant.map((p) => p.segons)) : 1;

  return (
    <Seccio
      id={idConcl("temps")}
      titol="Temps de paraula"
      icon={<Clock size={14} />}
      subtitol={e ? `${fmtDurada(e.durada)} de reunió · ${fmtDurada(e.segonsParlats)} de paraula · calculat per Clio a partir de la transcripció` : undefined}
    >
      {!e ? (
        <p className="text-[12px] text-text-secondary">Sense transcripció amb parlants no hi ha xifres de temps de paraula.</p>
      ) : (
        <div className="space-y-16">
          {e.perGrup.length > 0 && (
            <Bloc titol="Per bloc">
              <Barra100Blocs e={e} />
            </Bloc>
          )}

          {e.perParticipant.length > 0 && (
            <Bloc titol="Per persona">
              <ul className="space-y-10">
                {e.perParticipant.map((x) => {
                  const p = ctx.participants.get(x.participantId);
                  const nom = p?.nom ?? "Participant";
                  const colorP = p ? colorParticipant(p) : "#94a3b8";
                  return (
                    <li key={x.participantId} className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
                        <QuiXip qui={{ participantId: x.participantId, nom }} size={22} className="mr-auto" />
                        <span className="text-[12px] font-bold text-text-primary tabular-nums">{fmtDurada(x.segons)}</span>
                        <span className="text-[12px] text-text-secondary tabular-nums w-[52px] text-right">{fmtPct(x.pct)}</span>
                      </div>
                      <div
                        className="mt-4 h-[8px] rounded-full bg-slate-100 overflow-hidden"
                        role="meter"
                        aria-label={`Temps de paraula de ${nom}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(x.pct)}
                        aria-valuetext={`${fmtDurada(x.segons)}, ${fmtPct(x.pct)}`}
                      >
                        <span className="block h-full rounded-full transition-all motion-reduce:transition-none" style={{ width: `${(x.segons / max) * 100}%`, backgroundColor: colorP }} />
                      </div>
                      <p className="mt-4 flex flex-wrap items-center gap-x-10 gap-y-3 text-[11px] text-text-secondary">
                        <span>{plural(x.torns, "torn", "torns")}</span>
                        {x.torns > 0 && <span>{fmtDurada(x.segons / x.torns)} per torn</span>}
                        {x.preguntes > 0 && <span>{plural(x.preguntes, "pregunta", "preguntes")}</span>}
                        {x.ritme > 0 && <span>{x.ritme} paraules/min</span>}
                        {x.tornMesLlarg && (
                          <span className="inline-flex items-center gap-4">
                            Intervenció més llarga: {fmtDurada(x.tornMesLlarg.segons)}
                            <TempsXip segons={x.tornMesLlarg.inici} label={`Escolta la intervenció més llarga de ${nom}, al minut ${fmtTemps(x.tornMesLlarg.inici)}`} />
                          </span>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ul>
              {e.noIdentificat.segons > 0 && (
                <p className="mt-10 text-[12px] text-amber-900 rounded-small border border-amber-200 bg-amber-50/60 px-10 py-6">
                  {fmtDurada(e.noIdentificat.segons)} sense identificar ({plural(e.noIdentificat.veus.length, "veu", "veus")}, {plural(e.noIdentificat.torns, "torn", "torns")}).
                </p>
              )}
            </Bloc>
          )}

          {e.cronologia.length > 0 && e.durada > 0 && (
            <Bloc
              titol="Cronologia"
              dreta={
                ctx.grups.size > 0 ? (
                  <Segmentat
                    label="Color de la cronologia"
                    valor={color}
                    onChange={setColor}
                    opcions={[
                      { id: "persona", label: "Persona" },
                      { id: "bloc", label: "Bloc" },
                    ]}
                  />
                ) : undefined
              }
            >
              <Cronologia e={e} perBloc={color === "bloc"} />
            </Bloc>
          )}

          {observacions && (
            <Caixa titol="Lectura de la IA" to="slate">
              <p className="text-[12px] text-text-primary leading-relaxed">{observacions}</p>
            </Caixa>
          )}
        </div>
      )}
      {!e && observacions && (
        <Caixa titol="Lectura de la IA" to="slate" className="mt-10">
          <p className="text-[12px] text-text-primary leading-relaxed">{observacions}</p>
        </Caixa>
      )}
    </Seccio>
  );
}

function Cronologia({ e, perBloc: ambBloc }: { e: EstadistiquesReunio; perBloc: boolean }) {
  const ctx = useCtxInformeReunio();
  const colorDe = (pid: string | null) => {
    const p = pid ? ctx.participants.get(pid) : null;
    if (!p) return "#cbd5e1";
    if (ambBloc) return (p.grupParlantsId && ctx.grups.get(p.grupParlantsId)?.color) || "#cbd5e1";
    return colorParticipant(p);
  };
  const llegenda = ambBloc
    ? Array.from(ctx.grups.values())
        .sort((a, b) => a.ordre - b.ordre)
        .map((g) => ({ clau: g.id, nom: g.nom, color: g.color }))
    : e.perParticipant.map((x) => {
        const p = ctx.participants.get(x.participantId);
        return { clau: x.participantId, nom: p?.nom ?? "Participant", color: p ? colorParticipant(p) : "#94a3b8" };
      });
  return (
    <div className="min-w-0">
      <div
        className={`relative h-[24px] rounded-small bg-slate-100 overflow-hidden ${ctx.onSeek ? "cursor-pointer" : ""}`}
        aria-hidden
        onClick={(ev) => {
          if (!ctx.onSeek) return;
          const r = ev.currentTarget.getBoundingClientRect();
          ctx.onSeek(Math.floor(((ev.clientX - r.left) / r.width) * e.durada));
        }}
        title={ctx.onSeek ? "Prem per escoltar aquest moment" : undefined}
      >
        {e.cronologia.map((t, i) => (
          <span
            key={i}
            className="absolute inset-y-0"
            style={{ left: `${(t.inici / e.durada) * 100}%`, width: `${Math.max(0.15, ((t.fi - t.inici) / e.durada) * 100)}%`, backgroundColor: colorDe(t.participantId) }}
          />
        ))}
      </div>
      <p className="flex justify-between text-[10px] text-text-secondary mt-2 tabular-nums" aria-hidden>
        <span>00:00</span>
        <span>{fmtTemps(e.durada / 2)}</span>
        <span>{fmtTemps(e.durada)}</span>
      </p>
      <p className="sr-only">Cronologia dels torns de paraula al llarg de la reunió. Fes servir els botons de temps de cada persona per escoltar-ne les intervencions.</p>
      <ul className="mt-6 flex flex-wrap gap-x-12 gap-y-4 text-[11px] text-text-secondary" aria-hidden>
        {llegenda.map((l) => (
          <li key={l.clau} className="inline-flex items-center gap-4">
            <span className="w-[9px] h-[9px] rounded-[2px]" style={{ backgroundColor: l.color }} />
            {l.nom}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Perfil i estil (confidencial) ───────────────────────────────────────────

const COHERENCIA_COLOR = { ALTA: "emerald", MITJANA: "amber", BAIXA: "rose" } as const;
const COHERENCIA_LABEL = { ALTA: "Coherència alta amb el seu historial", MITJANA: "Coherència mitjana amb el seu historial", BAIXA: "Coherència baixa amb el seu historial" } as const;

export function tePerfil(p: ParticipantC): boolean {
  return !!(
    (p.estil && Object.values(p.estil).some((v) => v != null)) ||
    p.trets.length ||
    p.estrategiaObservada ||
    p.interessosDetectats.length ||
    p.respostaPressio ||
    p.comTractarProperaVegada ||
    p.puntsFebles.length ||
    p.comparatPerfil ||
    p.coherenciaHistorial ||
    p.fiabilitat
  );
}

export function SeccioPerfils({ items }: { items: ParticipantC[] }) {
  const ctx = useCtxInformeReunio();
  return (
    <SeccioConfidencial id={idConcl("perfils")} titol="Perfil i estil a la reunió" icon={<Fingerprint size={14} />} n={items.length}>
      <ul className="space-y-12">
        {items.map((p, i) => {
          const regidorId = p.regidorId ?? resolQui(ctx, quiDeParticipant(p))?.participant?.regidorId ?? undefined;
          const hrefFitxa = regidorId ? ctx.hrefFont?.({ tipus: "FITXA_REGIDOR", id: regidorId }) ?? null : null;
          const dims = p.estil ? ESTIL_COMUNICATIU.filter((d) => p.estil?.[d] != null) : [];
          return (
            <li key={p.participantId ?? i}>
              <Targeta>
                <div className="flex flex-wrap items-center gap-6 mb-8">
                  <QuiXip qui={quiDeParticipant(p)} size={30} className="mr-auto" />
                  {p.to && (
                    <Xip color={COLOR_TO_INTERVENCIO[p.to]} size="xs">
                      To {TO_INTERVENCIO_LABEL[p.to].toLowerCase()}
                    </Xip>
                  )}
                  {p.evasives != null && p.evasives > 0 && (
                    <Xip color="orange" size="xs">
                      {plural(p.evasives, "evasiva", "evasives")}
                    </Xip>
                  )}
                </div>
                {p.trets.length > 0 && (
                  <div className="flex flex-wrap gap-4 mb-10">
                    {p.trets.map((t, j) => (
                      <Xip key={j} color="violet" size="xs">
                        {t}
                      </Xip>
                    ))}
                  </div>
                )}
                <div className={`grid gap-14 ${dims.length ? "lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]" : ""}`}>
                  {dims.length > 0 && (
                    <Bloc titol="Estil observat (0-100)">
                      <div className="space-y-6">
                        {dims.map((d) => (
                          <Mesura100 key={d} label={ESTIL_LABEL[d]} valor={p.estil?.[d]} />
                        ))}
                      </div>
                    </Bloc>
                  )}
                  <div className="space-y-8 min-w-0">
                    <Linia etiqueta="Estratègia observada">{p.estrategiaObservada}</Linia>
                    {p.interessosDetectats.length > 0 && (
                      <Bloc titol="Què el mou">
                        <Vinyetes items={p.interessosDetectats} className="!text-[12px]" />
                      </Bloc>
                    )}
                    <Linia etiqueta="Com respon a la pressió">{p.respostaPressio}</Linia>
                    {p.puntsFebles.length > 0 && (
                      <Bloc titol="Punts febles">
                        <Vinyetes items={p.puntsFebles} className="!text-[12px]" marcador="−" />
                      </Bloc>
                    )}
                    <Linia etiqueta="Fiabilitat">{p.fiabilitat}</Linia>
                  </div>
                </div>
                {p.comTractarProperaVegada && (
                  <div className="mt-10 rounded-small border border-brand/15 bg-brand-light/50 px-10 py-8">
                    <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-brand mb-3">Com tractar-lo la propera vegada</p>
                    <p className="text-[12px] text-text-primary leading-relaxed">{p.comTractarProperaVegada}</p>
                  </div>
                )}
                {(p.coherenciaHistorial || p.comparatPerfil) && (
                  <div className="mt-10 space-y-6">
                    {p.coherenciaHistorial && (
                      <div className="flex flex-wrap items-start gap-6">
                        <Xip color={COHERENCIA_COLOR[p.coherenciaHistorial.nivell]} size="xs">
                          {COHERENCIA_LABEL[p.coherenciaHistorial.nivell]}
                        </Xip>
                        {p.coherenciaHistorial.resum && <p className="text-[12px] text-text-secondary leading-relaxed basis-full">{p.coherenciaHistorial.resum}</p>}
                      </div>
                    )}
                    {p.comparatPerfil && (
                      <p className="text-[12px] text-text-primary leading-relaxed">
                        <span className="font-semibold">Comparat amb el seu perfil habitual:</span> {p.comparatPerfil}
                      </p>
                    )}
                  </div>
                )}
                {hrefFitxa && (
                  <a
                    href={hrefFitxa}
                    className="mt-8 inline-flex items-center gap-4 min-h-[32px] text-[12px] font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-small"
                  >
                    Fitxa del regidor <ExternalLink size={12} aria-hidden />
                  </a>
                )}
              </Targeta>
            </li>
          );
        })}
      </ul>
    </SeccioConfidencial>
  );
}

// ─── Contradiccions (confidencial) ───────────────────────────────────────────

export function SeccioContradiccions({
  c,
  verificacions,
  onVerificar,
}: {
  c: C;
  verificacions: Record<string, { userId: string; at: string }>;
  onVerificar?: (index: number, verificat: boolean) => void;
}) {
  const ctx = useCtxInformeReunio();
  const items = c.discrepancies.map((d, index) => ({ d, index }));
  // Agrupació per persona
  const grups = new Map<string, { qui: QuiReunio; items: typeof items }>();
  for (const x of items) {
    const r = resolQui(ctx, x.d.qui);
    const k = r?.participant?.id ?? r?.nom ?? "_";
    const g = grups.get(k) ?? { qui: x.d.qui, items: [] };
    g.items.push(x);
    grups.set(k, g);
  }
  const pendents = items.filter((x) => !verificacions[String(x.index)]).length;
  const temaDe = (id: string | undefined) => (id ? c.temes.find((t) => t.temaId === id)?.titol ?? null : null);

  return (
    <SeccioConfidencial
      id={idConcl("contradiccions")}
      titol="Contradiccions"
      icon={<Scale size={14} />}
      n={items.length}
      subtitol={pendents ? `${pendents} per verificar per l'equip` : "Totes verificades per l'equip"}
    >
      <div className="space-y-16">
        {Array.from(grups.entries()).map(([k, g]) => (
          <div key={k} className="min-w-0">
            <h4 className="flex flex-wrap items-center gap-8 mb-8">
              <QuiXip qui={g.qui} size={26} />
              <span className="text-[11px] text-text-secondary">· {plural(g.items.length, "contradicció", "contradiccions")}</span>
            </h4>
            <ul className="space-y-10">
              {g.items.map(({ d, index }) => {
                const v = verificacions[String(index)];
                const tema = temaDe(d.temaId);
                return (
                  <li key={index}>
                    <Targeta accent={ACCENT_GRAVETAT[d.gravetat]}>
                      <div className="flex flex-wrap items-center gap-6 mb-8">
                        <h5 className="text-[14px] font-semibold text-text-primary leading-snug mr-auto min-w-0">{d.titol}</h5>
                        {tema && (
                          <Xip color="slate" size="xs">
                            {tema}
                          </Xip>
                        )}
                        <Xip color="rose" size="xs">
                          {TIPUS_DISCREPANCIA_LABEL[d.tipus]}
                        </Xip>
                        {v ? (
                          <Xip color="emerald" size="xs">
                            Verificada
                          </Xip>
                        ) : (
                          <Xip color="slate" size="xs">
                            Per verificar
                          </Xip>
                        )}
                      </div>
                      <div className="grid gap-8 sm:grid-cols-2">
                        <div className="rounded-small border border-border bg-background/60 px-10 py-8 min-w-0">
                          <p className="flex flex-wrap items-center gap-6 text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-4">
                            Ha dit a la reunió <TempsXip segons={d.araHaDit.inici} className="normal-case tracking-normal" />
                          </p>
                          <p className="text-[13px] italic text-text-primary leading-relaxed">«{d.araHaDit.text}»</p>
                        </div>
                        <div className="rounded-small border border-rose-200 bg-rose-50/40 px-10 py-8 min-w-0">
                          <p className="flex flex-wrap items-center gap-6 text-[10px] font-bold uppercase tracking-[1.5px] text-rose-800 mb-4">
                            Havia dit abans
                            {d.abansHaDit.data && <span className="normal-case tracking-normal font-semibold">· {fmtDataReunio(d.abansHaDit.data)}</span>}
                          </p>
                          <p className="text-[13px] text-text-primary leading-relaxed">{d.abansHaDit.text}</p>
                          <FontsLlista fonts={[d.abansHaDit.font]} ambCites={!!d.abansHaDit.font.cita && d.abansHaDit.font.cita !== d.abansHaDit.text} className="mt-6" />
                        </div>
                      </div>
                      {d.explicacio && (
                        <p className="text-[12px] text-text-secondary leading-relaxed mt-8">
                          <span className="font-semibold text-text-primary">Per què és rellevant:</span> {d.explicacio}
                        </p>
                      )}
                      <Linia etiqueta="Com verificar-ho" className="mt-4">
                        {d.comVerificar}
                      </Linia>
                      <div className="mt-10 pt-8 border-t border-border flex flex-wrap items-center gap-x-14 gap-y-6">
                        <Nivell valor={d.gravetat} label="Gravetat" />
                        <BarraConfianca valor={d.confianca} />
                        {d.usRecomanat && (
                          <span className="inline-flex items-center gap-6 text-[11px] text-text-secondary">
                            Ús recomanat <AccioSeguimentXip accio={d.usRecomanat} />
                          </span>
                        )}
                        <label
                          className={`ml-auto inline-flex items-center gap-6 min-h-[32px] px-8 rounded-small border text-[12px] font-semibold ${
                            v ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-border bg-surface text-text-primary"
                          } ${onVerificar ? "cursor-pointer hover:border-brand/40 focus-within:ring-2 focus-within:ring-brand/40" : "opacity-80"}`}
                        >
                          <input
                            type="checkbox"
                            checked={!!v}
                            disabled={!onVerificar}
                            onChange={() => onVerificar?.(index, !v)}
                            className="w-[16px] h-[16px] accent-[#0f4c81] cursor-pointer disabled:cursor-not-allowed"
                          />
                          Verificat per l&apos;equip
                          {v && <span className="font-normal text-[11px]">· {new Date(v.at).toLocaleDateString("ca-ES", { day: "numeric", month: "short" })}</span>}
                        </label>
                      </div>
                    </Targeta>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {pendents ? `${pendents} contradiccions per verificar` : "Totes les contradiccions estan verificades"}
      </p>
    </SeccioConfidencial>
  );
}

