"use client";

/**
 * Vista d'una anàlisi IA d'una sessió (lib/parlament-plens-ia.ts): resum,
 * punts (què s'ha debatut i decidit, vot de cada grup), posicionament per
 * grup, intervencions clau amb cites enllaçades al minut del visor, atacs al
 * nostre grup, compromisos del Govern, oportunitats, contradiccions, alertes,
 * temes i temps de paraula.
 */

import Link from "next/link";
import { AlertTriangle, Clock, Handshake, Lightbulb, ListOrdered, Megaphone, MessageSquareQuote, Shield, Sparkles, Swords, Tags, Users } from "lucide-react";
import {
  enllacMoment, formatSegons, POSTURA_LABEL, PRIORITAT_LABEL, RESULTAT_LABEL, SENTIT_LABEL, TIPUS_ATAC_LABEL, TIPUS_COMPROMIS_LABEL, TIPUS_OPORTUNITAT_LABEL, TO_LABEL,
  type AnalisiSessio, type Evidencia, type MetriquesSessio, type SentitVot,
} from "@/lib/parlament-plens-ia";
import { GrupChip, SectionCard, StatusBadge, type Tone } from "../ui";

export interface GrupInfo {
  codi: string;
  nom: string;
  sigles: string | null;
  color: string | null;
  propi: boolean;
}

interface Ctx {
  basePath: string;
  sessio: { id: string; organCodi: string };
  grups: Map<string, GrupInfo>;
  persones: Record<string, string>;
}

const SENTIT_TONE: Record<SentitVot, Tone> = { FAVOR: "success", CONTRA: "danger", ABSTENCIO: "warning", NO_VOTA: "neutral", DIVIDIT: "info" };
const PRIORITAT_TONE: Record<string, Tone> = { ALT: "danger", MITJA: "warning", BAIX: "neutral" };

function Grup({ ctx, codi }: { ctx: Ctx; codi?: string | null }) {
  if (!codi) return null;
  const g = ctx.grups.get(codi);
  return <GrupChip size="xs" label={g?.sigles ?? g?.nom ?? codi} color={g?.color ?? "#94a3b8"} title={g?.nom} propi={g?.propi} />;
}

function nomPersona(ctx: Ctx, id?: string | null, nom?: string | null): string | null {
  if (nom) return nom;
  if (!id) return null;
  return ctx.persones[id] ?? (id.startsWith("nom:") ? id.slice(4) : id);
}

/** Cita amb enllaç al minut exacte del visor. */
export function Moment({ ctx, e, label }: { ctx: Ctx; e: Evidencia | null | undefined; label?: string }) {
  if (!e || (typeof e.t !== "number" && !e.cita)) return null;
  const href = enllacMoment(ctx.basePath, ctx.sessio, e);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-6">
      {e.cita && <q className="text-[12.5px] italic text-text-secondary">{e.cita}</q>}
      {typeof e.t === "number" && (
        <Link href={href} className="inline-flex items-center gap-3 text-[11.5px] font-semibold text-brand hover:underline tabular-nums" title="Obre el vídeo en aquest moment">
          <Clock size={11} aria-hidden /> {label ?? formatSegons(e.t)}
        </Link>
      )}
    </span>
  );
}

function Llista({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-border">{children}</ul>;
}

function Item({ children }: { children: React.ReactNode }) {
  return <li className="py-10 first:pt-0 last:pb-0 space-y-4">{children}</li>;
}

export function AnalisiVista({
  analisi,
  metriques,
  ...c
}: {
  analisi: AnalisiSessio;
  metriques?: MetriquesSessio | null;
  basePath: string;
  sessio: { id: string; organCodi: string };
  grups: GrupInfo[];
  persones: Record<string, string>;
}) {
  const ctx: Ctx = { basePath: c.basePath, sessio: c.sessio, grups: new Map(c.grups.map((g) => [g.codi, g])), persones: c.persones };
  const a = analisi;
  return (
    <div className="space-y-14">
      <SectionCard title={a.titular ?? "Resum de la sessió"} icon={<Sparkles size={15} />}>
        <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{a.resum}</p>
        {a.alertes.length > 0 && (
          <ul className="mt-12 space-y-6">
            {a.alertes.map((x, i) => (
              <li key={i} className={`flex items-start gap-8 rounded-small border px-10 py-8 ${x.nivell === "ALT" ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
                <AlertTriangle size={14} className={x.nivell === "ALT" ? "text-red-600 mt-[2px]" : "text-amber-600 mt-[2px]"} aria-hidden />
                <div className="min-w-0 space-y-2">
                  <p className="text-[12.5px] text-text-primary">{x.text}</p>
                  {x.evidencies.slice(0, 2).map((e, j) => <Moment key={j} ctx={ctx} e={e} />)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      {a.punts.length > 0 && (
        <SectionCard title={`Punts (${a.punts.length})`} icon={<ListOrdered size={15} />} description="Què s'ha debatut i decidit i com ha votat cada grup">
          <Llista>
            {a.punts.map((p, i) => (
              <Item key={i}>
                <div className="flex flex-wrap items-center gap-6">
                  <p className="text-[13px] font-semibold text-text-primary">{p.titol}</p>
                  {p.resultat && (
                    <StatusBadge size="xs" tone={p.resultat === "APROVAT" ? "success" : p.resultat === "REBUTJAT" ? "danger" : "neutral"} dot>
                      {RESULTAT_LABEL[p.resultat] ?? p.resultat}
                    </StatusBadge>
                  )}
                  {p.votsFont && <span className="text-[10.5px] text-text-tertiary">vots: {p.votsFont === "ACORD" ? "acord publicat" : p.votsFont === "AMBDUES" ? "acord i transcripció" : "transcripció"}</span>}
                  <Moment ctx={ctx} e={p} />
                </div>
                {p.resum && <p className="text-[12.5px] text-text-secondary">{p.resum}</p>}
                {p.decisio && <p className="text-[12.5px] text-text-primary"><span className="font-semibold">Decisió:</span> {p.decisio}</p>}
                {Object.keys(p.vots).length > 0 && (
                  <div className="flex flex-wrap gap-4">
                    {Object.entries(p.vots).map(([g, s]) => (
                      <span key={g} className="inline-flex items-center gap-3">
                        <Grup ctx={ctx} codi={g} />
                        <StatusBadge size="xs" tone={SENTIT_TONE[s]}>{SENTIT_LABEL[s]}</StatusBadge>
                      </span>
                    ))}
                  </div>
                )}
                {p.posicions.length > 0 && (
                  <details className="group">
                    <summary className="cursor-pointer text-[11.5px] font-medium text-brand list-none">Posicions ({p.posicions.length})</summary>
                    <ul className="mt-6 space-y-6 pl-8 border-l-2 border-border">
                      {p.posicions.map((x, j) => (
                        <li key={j} className="text-[12.5px] space-y-2">
                          <div className="flex flex-wrap items-center gap-6">
                            <Grup ctx={ctx} codi={x.grupCodi} />
                            {nomPersona(ctx, x.personaId) && <span className="font-medium">{nomPersona(ctx, x.personaId)}</span>}
                            <StatusBadge size="xs" tone={x.postura === "DEFENSA" ? "success" : x.postura === "CRITICA" ? "danger" : "neutral"}>{POSTURA_LABEL[x.postura]}</StatusBadge>
                          </div>
                          {x.arguments.length > 0 && <p className="text-text-secondary">{x.arguments.join(" · ")}</p>}
                          <Moment ctx={ctx} e={x} />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </Item>
            ))}
          </Llista>
        </SectionCard>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-14 items-start">
        {a.posicionaments.length > 0 && (
          <SectionCard title="Posicionament per grup" icon={<Users size={15} />}>
            <Llista>
              {a.posicionaments.map((p, i) => (
                <Item key={i}>
                  <div className="flex flex-wrap items-center gap-6">
                    <Grup ctx={ctx} codi={p.grupCodi} />
                    {p.to && <span className="text-[11px] text-text-tertiary">{TO_LABEL[p.to]}</span>}
                  </div>
                  <p className="text-[12.5px] text-text-primary">{p.resum}</p>
                  {p.temes.length > 0 && <p className="text-[11.5px] text-text-tertiary">{p.temes.join(" · ")}</p>}
                  <Moment ctx={ctx} e={p} />
                </Item>
              ))}
            </Llista>
          </SectionCard>
        )}

        {a.atacs.length > 0 && (
          <SectionCard title="Atacs i al·lusions al nostre grup" icon={<Swords size={15} />}>
            <Llista>
              {a.atacs.map((x, i) => (
                <Item key={i}>
                  <div className="flex flex-wrap items-center gap-6">
                    <StatusBadge size="xs" tone={x.tipus === "ELOGI" ? "success" : (x.gravetat ?? 0) >= 0.66 ? "danger" : "warning"}>{TIPUS_ATAC_LABEL[x.tipus]}</StatusBadge>
                    {nomPersona(ctx, x.dePersonaId, x.deNom) && <span className="text-[12.5px] font-medium">{nomPersona(ctx, x.dePersonaId, x.deNom)}</span>}
                    <Grup ctx={ctx} codi={x.deGrupCodi} />
                    {x.contraPersonaId && <span className="text-[11.5px] text-text-tertiary">→ {nomPersona(ctx, x.contraPersonaId)}</span>}
                  </div>
                  <p className="text-[12.5px] text-text-primary">{x.descripcio}</p>
                  <Moment ctx={ctx} e={x} />
                  {x.respostaSuggerida && <p className="text-[12px] text-emerald-800 bg-emerald-50 rounded-small px-8 py-6"><Shield size={11} className="inline mr-4" aria-hidden />{x.respostaSuggerida}</p>}
                </Item>
              ))}
            </Llista>
          </SectionCard>
        )}

        {a.compromisos.length > 0 && (
          <SectionCard title="Compromisos i anuncis del Govern" icon={<Handshake size={15} />}>
            <Llista>
              {a.compromisos.map((k, i) => (
                <Item key={i}>
                  <p className="text-[12.5px] text-text-primary font-medium">{k.text}</p>
                  <p className="text-[11.5px] text-text-secondary">
                    {[nomPersona(ctx, k.personaId, k.nom), k.carrec, k.departament].filter(Boolean).join(" · ")}
                    {k.termini && <> · termini: <span className="font-medium">{k.termini}</span></>}
                    {k.dataPrevista && <> ({k.dataPrevista})</>}
                    {" · "}{TIPUS_COMPROMIS_LABEL[k.tipus]}
                  </p>
                  <Moment ctx={ctx} e={k} />
                </Item>
              ))}
            </Llista>
          </SectionCard>
        )}

        {a.oportunitats.length > 0 && (
          <SectionCard title="Oportunitats per al nostre grup" icon={<Lightbulb size={15} />}>
            <Llista>
              {a.oportunitats.map((o, i) => (
                <Item key={i}>
                  <div className="flex flex-wrap items-center gap-6">
                    <StatusBadge size="xs" tone={PRIORITAT_TONE[o.prioritat]}>{PRIORITAT_LABEL[o.prioritat]}</StatusBadge>
                    <span className="text-[11px] font-semibold text-text-secondary">{TIPUS_OPORTUNITAT_LABEL[o.tipus]}</span>
                    <p className="text-[12.5px] font-semibold text-text-primary">{o.titol}</p>
                  </div>
                  <p className="text-[12.5px] text-text-secondary">{o.descripcio}</p>
                  {(o.destinatari || o.organ) && <p className="text-[11.5px] text-text-tertiary">{[o.destinatari, o.organ].filter(Boolean).join(" · ")}</p>}
                  {o.textProposat && <p className="text-[12px] bg-slate-50 border border-border rounded-small px-8 py-6 whitespace-pre-line">{o.textProposat}</p>}
                  {o.evidencies.slice(0, 2).map((e, j) => <Moment key={j} ctx={ctx} e={e} />)}
                </Item>
              ))}
            </Llista>
          </SectionCard>
        )}
      </div>

      {a.intervencionsClau.length > 0 && (
        <SectionCard title="Intervencions clau" icon={<MessageSquareQuote size={15} />}>
          <Llista>
            {a.intervencionsClau.map((x, i) => (
              <Item key={i}>
                <div className="flex flex-wrap items-center gap-6">
                  <span className="text-[12.5px] font-semibold">{nomPersona(ctx, x.personaId, x.nom) ?? "—"}</span>
                  <Grup ctx={ctx} codi={x.grupCodi} />
                  {x.rol === "GOVERN" && <StatusBadge size="xs" tone="info">Govern</StatusBadge>}
                  {x.tema && <span className="text-[11.5px] text-text-tertiary">{x.tema}</span>}
                </div>
                <p className="text-[12.5px] text-text-primary">{x.resum}</p>
                <Moment ctx={ctx} e={x} />
              </Item>
            ))}
          </Llista>
        </SectionCard>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-14 items-start">
        {a.contradiccions.length > 0 && (
          <SectionCard title="Contradiccions" icon={<Megaphone size={15} />}>
            <Llista>
              {a.contradiccions.map((x, i) => (
                <Item key={i}>
                  <div className="flex flex-wrap items-center gap-6">
                    {nomPersona(ctx, x.personaId) && <span className="text-[12.5px] font-medium">{nomPersona(ctx, x.personaId)}</span>}
                    <Grup ctx={ctx} codi={x.grupCodi} />
                  </div>
                  <p className="text-[12.5px]">{x.descripcio}</p>
                  {x.evidencies.map((e, j) => <div key={j}><Moment ctx={ctx} e={e} /></div>)}
                </Item>
              ))}
            </Llista>
          </SectionCard>
        )}
        {(a.temes.length > 0 || a.momentsClau.length > 0) && (
          <SectionCard title="Temes i moments clau" icon={<Tags size={15} />}>
            <Llista>
              {a.temes.map((t, i) => (
                <Item key={`t${i}`}>
                  <div className="flex flex-wrap items-center gap-6">
                    <span className="text-[12.5px] font-semibold">{t.titol}</span>
                    <Grup ctx={ctx} codi={t.grupDominant} />
                    <Moment ctx={ctx} e={t} />
                  </div>
                  {t.resum && <p className="text-[12px] text-text-secondary">{t.resum}</p>}
                </Item>
              ))}
              {a.momentsClau.map((m, i) => (
                <Item key={`m${i}`}>
                  <div className="flex flex-wrap items-center gap-6">
                    <span className="text-[12.5px] font-medium">{m.titol}</span>
                    <Moment ctx={ctx} e={m} />
                  </div>
                  {m.descripcio && <p className="text-[12px] text-text-secondary">{m.descripcio}</p>}
                </Item>
              ))}
            </Llista>
          </SectionCard>
        )}
      </div>

      {metriques && metriques.total > 0 && <TempsParaula m={metriques} ctx={ctx} />}

      {a.limitacions.length > 0 && (
        <div className="rounded-small border border-amber-200 bg-amber-50 px-12 py-10">
          <p className="text-[12px] font-semibold text-amber-800">Limitacions de l&apos;anàlisi</p>
          <ul className="mt-4 list-disc pl-16 text-[12px] text-amber-900 space-y-2">
            {a.limitacions.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function TempsParaula({ m, ctx }: { m: MetriquesSessio; ctx: Ctx }) {
  const max = Math.max(1, ...m.perGrup.map((g) => g.segons), m.govern);
  const files = [...m.perGrup.map((g) => ({ k: g.grupCodi, label: ctx.grups.get(g.grupCodi)?.sigles ?? g.nom, color: ctx.grups.get(g.grupCodi)?.color ?? "#94a3b8", segons: g.segons, n: g.intervencions })), ...(m.govern ? [{ k: "govern", label: "Govern", color: "#475569", segons: m.govern, n: 0 }] : [])].sort((a, b) => b.segons - a.segons);
  return (
    <SectionCard title="Temps de paraula" icon={<Clock size={15} />} description={`Calculat per Clio a partir de la transcripció · total ${formatSegons(m.total)}`}>
      <ul className="space-y-6">
        {files.map((f) => (
          <li key={f.k} className="grid grid-cols-[90px_minmax(0,1fr)_64px] items-center gap-8 text-[12px]">
            <span className="truncate font-medium" title={f.label}>{f.label}</span>
            <span className="h-[8px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
              <span className="block h-full rounded-full" style={{ width: `${Math.round((f.segons / max) * 100)}%`, background: f.color }} />
            </span>
            <span className="tabular-nums text-right text-text-secondary">{formatSegons(f.segons)}</span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
