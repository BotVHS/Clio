"use client";

import Link from "next/link";
import {
  Activity, AlertTriangle, ArrowRight, Bot, CalendarDays, CheckSquare, ClipboardCheck, Ear, Inbox, Layers, Lightbulb,
  ListChecks, Map as MapIcon, Plug, Sparkles, Star, Target, UserCheck, Wallet,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { useTauler } from "@/lib/hooks-programa";
import { PUNT_ESTATS, PUNT_ESTAT_LABEL } from "@/lib/programa/constants";
import { formatEuros } from "@/lib/programa/tipus";
import {
  CardLabel, EixDot, EstatPuntChip, ProgressBar, PUNT_ESTAT_CFG, SectionHeader, esVencuda, fa, formatData,
} from "../ui";
import { EstatsBar, ErrorState, descriuActivitat, diesFins, pct, useRutesPrograma } from "./shared";
import type { ProgramaCtx } from "./ProgramaWorkspace";

function TaulerSkeleton() {
  return (
    <div className="space-y-16">
      <Skeleton className="h-[150px] rounded-card" />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
        {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-[180px] rounded-card" />)}
      </div>
    </div>
  );
}

function Rang({ min, max }: { min: number; max: number }) {
  if (!min && !max) return <>—</>;
  if (Math.round(min) === Math.round(max)) return <>{formatEuros(min)}</>;
  return <>{formatEuros(min)} – {formatEuros(max)}</>;
}

export function TaulerTab({ ctx }: { ctx: ProgramaCtx }) {
  const rutes = useRutesPrograma();
  const { programa, setParams } = ctx;
  const { data: t, isLoading, error, refetch } = useTauler(programa.id);

  if (isLoading) return <TaulerSkeleton />;
  if (error || !t) return <ErrorState error={error} onRetry={() => refetch()} title="No s'ha pogut carregar el tauler" />;

  const actius = t.punts.total - t.punts.perEstat.DESCARTAT;
  const maxAny = Math.max(1, t.mesures.perAny["1"], t.mesures.perAny["2"], t.mesures.perAny["3"], t.mesures.perAny["4"], t.mesures.perAny.sense);
  const coberts = t.cobertura.filter((c) => c.punts > 0).length;
  const meus = t.pendentsPerMi;
  const totalMeus = meus.punts.length + meus.tasques.length + meus.revisions.length;

  return (
    <div className="space-y-16">
      {/* ─── Estat dels punts ─────────────────────────────────────────── */}
      <Card className="p-20">
        <div className="flex items-center justify-between gap-12 mb-12 flex-wrap">
          <CardLabel icon={Layers}>Estat dels punts</CardLabel>
          <p className="text-[12px] text-text-secondary">
            <span className="font-semibold text-text-primary tabular-nums">{t.punts.perEstat.APROVAT}</span> de <span className="tabular-nums">{actius}</span> aprovats ·{" "}
            completesa mitjana <span className="font-semibold text-text-primary tabular-nums">{t.punts.completesaMitjana}%</span>
          </p>
        </div>
        <EstatsBar perEstat={t.punts.perEstat} height={10} ometreDescartats />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-8 mt-14">
          {PUNT_ESTATS.map((e) => {
            const I = PUNT_ESTAT_CFG[e].icon;
            const n = t.punts.perEstat[e];
            return (
              <button
                key={e}
                type="button"
                onClick={() => setParams({ tab: "punts", estat: e })}
                className="group text-left bg-background hover:bg-surface border border-border hover:border-text-tertiary hover:shadow-card rounded-card px-12 py-10 transition-all"
                aria-label={`${PUNT_ESTAT_LABEL[e]}: ${n} punts. Veure'ls`}
              >
                <div className="flex items-center gap-6">
                  <span className={`w-[22px] h-[22px] rounded-small flex items-center justify-center text-white ${PUNT_ESTAT_CFG[e].tile}`}><I size={12} aria-hidden /></span>
                  <span className="text-[11px] font-medium text-text-secondary truncate">{PUNT_ESTAT_LABEL[e]}</span>
                </div>
                <p className="text-[22px] font-bold text-text-primary tabular-nums mt-6 leading-none flex items-baseline gap-6">
                  {n}
                  <ArrowRight size={12} className="text-text-tertiary opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden />
                </p>
              </button>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-16">
        {/* ─── Columna principal ─────────────────────────────────────── */}
        <div className="lg:col-span-2 space-y-16">
          <Card>
            <CardLabel icon={Target}>Progrés per eix</CardLabel>
            {t.perEix.length === 0 ? (
              <p className="text-[12px] text-text-tertiary">Encara no hi ha eixos ni punts.</p>
            ) : (
              <ul className="space-y-12">
                {t.perEix.map((e) => (
                  <li key={e.eixId ?? "sense"}>
                    <button
                      type="button"
                      onClick={() => setParams({ tab: "punts", eix: e.eixId ?? "sense" })}
                      className="w-full text-left group"
                    >
                      <div className="flex items-center gap-8 mb-5">
                        <EixDot color={e.color} />
                        <span className="text-[13px] font-medium text-text-primary group-hover:text-brand transition-colors truncate">{e.nom}</span>
                        <span className="ml-auto text-[11px] text-text-tertiary tabular-nums whitespace-nowrap">
                          {e.aprovats}/{e.punts} aprovats · <span className="font-semibold text-text-secondary">{e.completesa}%</span>
                        </span>
                      </div>
                      <div className="relative h-[6px] bg-border rounded-full overflow-hidden" role="progressbar" aria-valuenow={e.completesa} aria-valuemin={0} aria-valuemax={100} aria-label={`Completesa de ${e.nom}`}>
                        <div className="absolute inset-y-0 left-0 rounded-full opacity-35" style={{ width: `${e.completesa}%`, background: e.color ?? "#94A3B8" }} />
                        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct(e.aprovats, e.punts)}%`, background: e.color ?? "#94A3B8" }} />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {t.perEix.length > 0 && (
              <p className="text-[11px] text-text-tertiary mt-12">La barra sòlida indica els punts aprovats; la clara, la completesa mitjana.</p>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-8">
              <CardLabel icon={UserCheck}>Pendents per a mi</CardLabel>
              {totalMeus > 0 && <span className="text-[10px] font-semibold text-text-tertiary bg-background border border-border px-7 py-[2px] rounded-pill tabular-nums -mt-8">{totalMeus}</span>}
            </div>
            {totalMeus === 0 ? (
              <p className="text-[12px] text-text-tertiary flex items-center gap-6"><CheckSquare size={13} aria-hidden />No tens res pendent ara mateix.</p>
            ) : (
              <div className="space-y-14">
                {meus.revisions.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold text-amber-700 mb-6 flex items-center gap-5"><ClipboardCheck size={12} aria-hidden />Punts esperant la teva aprovació</p>
                    <ul className="divide-y divide-border border border-amber-200 bg-amber-50/40 rounded-small">
                      {meus.revisions.map((r) => (
                        <li key={r.id}>
                          <Link href={rutes.punt(programa.id, r.id)} className="flex items-center gap-8 px-10 py-7 text-[13px] text-text-primary hover:bg-amber-50 transition-colors">
                            <span className="truncate flex-1">{r.titol}</span>
                            <span className="text-[11px] font-medium text-amber-700 whitespace-nowrap">Revisar</span>
                            <ArrowRight size={12} className="text-amber-600" aria-hidden />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {meus.punts.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold text-text-secondary mb-6">Punts dels quals ets responsable</p>
                    <ul className="divide-y divide-border border border-border rounded-small">
                      {meus.punts.map((p) => (
                        <li key={p.id}>
                          <Link href={rutes.punt(programa.id, p.id)} className="flex items-center gap-8 px-10 py-7 text-[13px] text-text-primary hover:bg-background transition-colors">
                            <span className="truncate flex-1">{p.titol}</span>
                            <EstatPuntChip estat={p.estat} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {meus.tasques.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold text-text-secondary mb-6">Les meves tasques</p>
                    <ul className="divide-y divide-border border border-border rounded-small">
                      {meus.tasques.map((tq) => {
                        const vencuda = esVencuda(tq.dataLimit);
                        const contingut = (
                          <>
                            <CheckSquare size={13} className={vencuda ? "text-red-500" : "text-text-tertiary"} aria-hidden />
                            <span className="truncate flex-1">{tq.titol}</span>
                            {tq.dataLimit && (
                              <span className={`text-[11px] whitespace-nowrap tabular-nums ${vencuda ? "text-red-600 font-semibold" : "text-text-tertiary"}`}>
                                {vencuda ? "Vençuda · " : ""}{formatData(tq.dataLimit, { day: "numeric", month: "short" })}
                              </span>
                            )}
                          </>
                        );
                        return (
                          <li key={tq.id}>
                            {tq.puntId ? (
                              <Link href={rutes.punt(programa.id, tq.puntId, "seguiment")} className={`flex items-center gap-8 px-10 py-7 text-[13px] text-text-primary hover:bg-background transition-colors ${vencuda ? "bg-red-50/40" : ""}`}>{contingut}</Link>
                            ) : (
                              <div className={`flex items-center gap-8 px-10 py-7 text-[13px] text-text-primary ${vencuda ? "bg-red-50/40" : ""}`}>{contingut}</div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* ─── Mesures ─────────────────────────────────────────────── */}
          <Card>
            <CardLabel icon={ListChecks}>Mesures del programa</CardLabel>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-14">
              <div>
                <p className="text-[11px] text-text-tertiary">Acceptades</p>
                <p className="text-[20px] font-bold text-text-primary tabular-nums leading-tight">{t.mesures.acceptades}<span className="text-[12px] font-medium text-text-tertiary"> / {t.mesures.total}</span></p>
              </div>
              <div>
                <p className="text-[11px] text-text-tertiary flex items-center gap-4"><Star size={10} aria-hidden />Compromisos estrella</p>
                <p className="text-[20px] font-bold text-text-primary tabular-nums leading-tight">{t.mesures.destacades}</p>
              </div>
              <div className="col-span-2">
                <p className="text-[11px] text-text-tertiary flex items-center gap-4"><Wallet size={10} aria-hidden />Inversió estimada</p>
                <p className="text-[15px] font-bold text-text-primary tabular-nums leading-tight mt-3"><Rang min={t.mesures.inversioMin} max={t.mesures.inversioMax} /></p>
                <p className="text-[11px] text-text-tertiary mt-3">Despesa corrent anual: <span className="font-medium text-text-secondary tabular-nums"><Rang min={t.mesures.despesaAnualMin} max={t.mesures.despesaAnualMax} /></span></p>
              </div>
            </div>
            <div className="mt-16 pt-14 border-t border-border grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-16 items-end">
              <div>
                <p className="text-[11px] font-semibold text-text-secondary mb-8">Calendari de mandat (inici de les mesures acceptades)</p>
                <div className="flex items-end gap-10 h-[72px]" role="img" aria-label={`Any 1: ${t.mesures.perAny["1"]}, any 2: ${t.mesures.perAny["2"]}, any 3: ${t.mesures.perAny["3"]}, any 4: ${t.mesures.perAny["4"]}, sense calendari: ${t.mesures.perAny.sense}`}>
                  {(["1", "2", "3", "4", "sense"] as const).map((k) => {
                    const n = t.mesures.perAny[k];
                    return (
                      <div key={k} className="flex-1 flex flex-col items-center gap-4 h-full justify-end">
                        <span className="text-[10px] font-semibold text-text-secondary tabular-nums">{n}</span>
                        <div className={`w-full max-w-[44px] rounded-t-[4px] ${k === "sense" ? "bg-slate-200" : "bg-slate-600"}`} style={{ height: `${Math.max(3, (n / maxAny) * 44)}px` }} />
                        <span className="text-[10px] text-text-tertiary whitespace-nowrap">{k === "sense" ? "Sense" : `Any ${k}`}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
              {t.mesures.senseCost > 0 && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-small px-10 py-6 flex items-center gap-6 sm:max-w-[200px]">
                  <AlertTriangle size={12} className="flex-shrink-0" aria-hidden />
                  {t.mesures.senseCost} {t.mesures.senseCost === 1 ? "mesura acceptada sense cost estimat" : "mesures acceptades sense cost estimat"}
                </p>
              )}
            </div>
          </Card>

          {/* ─── Cobertura ───────────────────────────────────────────── */}
          <Card>
            <div className="flex items-center justify-between gap-8 flex-wrap">
              <CardLabel icon={MapIcon}>Cobertura de competències municipals</CardLabel>
              <p className="text-[11px] text-text-secondary -mt-8">
                <span className="font-semibold text-text-primary tabular-nums">{coberts}</span> de {t.cobertura.length} àmbits coberts
              </p>
            </div>
            <ProgressBar value={pct(coberts, t.cobertura.length)} color="bg-green-500" label="Cobertura de competències" className="mb-12" />
            <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
              {t.cobertura.map((c) => {
                const buit = c.punts === 0;
                return (
                  <li key={c.ambit} className={`flex items-center gap-8 px-9 py-6 rounded-small border text-[12px] ${buit ? "border-amber-200 bg-amber-50 text-amber-800" : "border-border bg-background text-text-secondary"}`}>
                    {buit ? <AlertTriangle size={11} className="flex-shrink-0 text-amber-600" aria-hidden /> : <span className="w-[6px] h-[6px] rounded-full bg-green-500 flex-shrink-0" aria-hidden />}
                    <span className="truncate flex-1" title={c.label}>{c.label}</span>
                    <span className={`tabular-nums font-semibold ${buit ? "text-amber-700" : "text-text-primary"}`}>{buit ? "Sense punts" : c.punts}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        {/* ─── Columna lateral ─────────────────────────────────────── */}
        <div className="space-y-16">
          <button
            type="button"
            onClick={() => setParams({ tab: "revisio" })}
            className={`w-full text-left rounded-card border p-16 transition-all hover:shadow-card-hover ${t.pendentsRevisio.total > 0 ? "border-violet-200 bg-violet-50/60 hover:border-violet-300" : "border-border bg-surface shadow-card"}`}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700 mb-8 flex items-center gap-6"><Sparkles size={11} aria-hidden />Contingut IA/MCP per revisar</p>
            <div className="flex items-end justify-between gap-8">
              <p className="text-[28px] font-bold text-text-primary tabular-nums leading-none">{t.pendentsRevisio.total}</p>
              <span className="text-[12px] font-medium text-violet-700 flex items-center gap-4">Revisar <ArrowRight size={12} aria-hidden /></span>
            </div>
            <div className="flex gap-12 mt-8 text-[11px] text-text-secondary">
              <span className="flex items-center gap-4"><Bot size={11} aria-hidden />Assistent IA: <strong className="tabular-nums">{t.pendentsRevisio.ia}</strong></span>
              <span className="flex items-center gap-4"><Plug size={11} aria-hidden />MCP: <strong className="tabular-nums">{t.pendentsRevisio.mcp}</strong></span>
            </div>
          </button>

          <Card>
            <CardLabel icon={CalendarDays}>Properes dates</CardLabel>
            {t.properesDates.length === 0 ? (
              <p className="text-[12px] text-text-tertiary">Cap data límit propera.</p>
            ) : (
              <ul className="space-y-8">
                {t.properesDates.map((d) => {
                  const dies = diesFins(d.dataLimit) ?? 0;
                  const vencuda = dies < 0;
                  const href = d.puntId ? rutes.punt(programa.id, d.puntId, d.tipus === "tasca" ? "seguiment" : undefined) : null;
                  const inner = (
                    <>
                      <span className={`flex flex-col items-center justify-center w-[38px] h-[38px] rounded-small border flex-shrink-0 ${vencuda ? "border-red-200 bg-red-50 text-red-700" : dies <= 7 ? "border-amber-200 bg-amber-50 text-amber-800" : "border-border bg-background text-text-secondary"}`}>
                        <span className="text-[13px] font-bold leading-none tabular-nums">{new Date(d.dataLimit).getDate()}</span>
                        <span className="text-[9px] uppercase">{new Date(d.dataLimit).toLocaleDateString("ca-ES", { month: "short" }).replace(".", "")}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12px] text-text-primary truncate">{d.titol}</span>
                        <span className={`block text-[11px] ${vencuda ? "text-red-600 font-medium" : "text-text-tertiary"}`}>
                          {d.tipus === "punt" ? "Punt" : "Tasca"} · {vencuda ? `vençuda fa ${-dies} d` : dies === 0 ? "avui" : `d'aquí ${dies} d`}
                        </span>
                      </span>
                    </>
                  );
                  return (
                    <li key={`${d.tipus}-${d.id}`}>
                      {href ? <Link href={href} className="flex items-center gap-10 rounded-small hover:bg-background -mx-4 px-4 py-2 transition-colors">{inner}</Link> : <div className="flex items-center gap-10">{inner}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card>
            <CardLabel icon={Ear}>Escolta</CardLabel>
            <div className="space-y-12">
              <div>
                <div className="flex items-baseline justify-between text-[12px] mb-4">
                  <span className="text-text-secondary">Entitats reunides</span>
                  <span className="font-semibold text-text-primary tabular-nums">{t.escolta.entitatsReunides}/{t.escolta.entitats}</span>
                </div>
                <ProgressBar value={pct(t.escolta.entitatsReunides, t.escolta.entitats)} color="bg-slate-600" label="Entitats reunides" />
              </div>
              <div>
                <div className="flex items-baseline justify-between text-[12px] mb-4">
                  <span className="text-text-secondary">Demandes incorporades</span>
                  <span className="font-semibold text-text-primary tabular-nums">{pct(t.escolta.demandesIncorporades, t.escolta.demandes)}%</span>
                </div>
                <ProgressBar value={pct(t.escolta.demandesIncorporades, t.escolta.demandes)} color="bg-green-500" label="Demandes incorporades" />
                <p className="text-[11px] text-text-tertiary mt-3 tabular-nums">{t.escolta.demandesIncorporades} de {t.escolta.demandes} demandes recollides</p>
              </div>
              <div className="flex items-center justify-between text-[12px] pt-8 border-t border-border">
                <span className="text-text-secondary">Actes de reunions</span>
                <span className="font-semibold text-text-primary tabular-nums">{t.escolta.actes}</span>
              </div>
              <button type="button" onClick={() => setParams({ tab: "escolta" })} className="text-[12px] font-medium text-brand hover:underline flex items-center gap-4">
                Obrir l&apos;escolta <ArrowRight size={11} aria-hidden />
              </button>
            </div>
          </Card>

          <Card>
            <CardLabel icon={Lightbulb}>Idees</CardLabel>
            <div className="grid grid-cols-3 gap-8 text-center">
              <div>
                <p className="text-[20px] font-bold text-text-primary tabular-nums leading-tight">{t.idees.total}</p>
                <p className="text-[10px] text-text-tertiary uppercase tracking-wider mt-2">Total</p>
              </div>
              <button type="button" onClick={() => setParams({ tab: "idees" })} className="rounded-small hover:bg-background transition-colors">
                <p className={`text-[20px] font-bold tabular-nums leading-tight ${t.idees.safata > 0 ? "text-amber-700" : "text-text-primary"}`}>{t.idees.safata}</p>
                <p className="text-[10px] text-text-tertiary uppercase tracking-wider mt-2 flex items-center justify-center gap-3"><Inbox size={9} aria-hidden />Safata</p>
              </button>
              <div>
                <p className="text-[20px] font-bold text-green-700 tabular-nums leading-tight">{t.idees.incorporades}</p>
                <p className="text-[10px] text-text-tertiary uppercase tracking-wider mt-2">Incorporades</p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* ─── Activitat recent ─────────────────────────────────────────── */}
      <section className="space-y-12">
        <SectionHeader icon={Activity} title="Activitat recent" />
        {t.activitatRecent.length === 0 ? (
          <p className="text-[12px] text-text-tertiary">Encara no hi ha activitat.</p>
        ) : (
          <ol className="relative border-l border-border ml-8 space-y-12">
            {t.activitatRecent.map((a) => {
              const d = descriuActivitat(a);
              const extern = a.via === "MCP" || a.via === "IA";
              return (
                <li key={a.id} className="pl-16 relative">
                  <span className={`absolute -left-[5px] top-[5px] w-[9px] h-[9px] rounded-full ring-4 ring-background ${extern ? "bg-violet-500" : "bg-slate-400"}`} aria-hidden />
                  <p className="text-[12px] text-text-secondary leading-snug">
                    <span className="font-semibold text-text-primary">{d.qui}</span> {d.que}
                    {d.objecte && (
                      a.puntId ? (
                        <> <Link href={rutes.punt(programa.id, a.puntId)} className="text-text-primary hover:text-brand hover:underline">{d.objecte}</Link></>
                      ) : (
                        <> <span className="text-text-primary">{d.objecte}</span></>
                      )
                    )}
                    {a.via === "MCP" && <span className="ml-6 text-[10px] font-semibold text-cyan-700">via MCP{a.clientNom ? ` · ${a.clientNom}` : ""}</span>}
                    {a.via === "IA" && <span className="ml-6 text-[10px] font-semibold text-violet-700">amb IA</span>}
                  </p>
                  <p className="text-[11px] text-text-tertiary mt-1">{fa(a.createdAt)}</p>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
