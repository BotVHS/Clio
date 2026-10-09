"use client";

/**
 * Llista de mocions pròpies en preparació: resum (actives, terminis urgents),
 * filtres per estat i per ple, targetes amb stepper compacte, data límit amb
 * compte enrere, probabilitat d'aprovació i resultat. «Nova moció» i
 * configuració del ROM.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CalendarDays, FileText, Gavel, Loader2, Plus, Settings2, Sparkles, Target, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState, HeroCard, ToolButton, controlCls } from "@/components/municipi/tauler/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { dataCurta, tempsRelatiu } from "@/components/municipi/preparacio/ui";
import { usePreparacions } from "@/components/municipi/preparacio/usePreparacio";
import { TIPUS_MOCIO_LABEL } from "@/lib/municipi-coneixement-api";
import { ESTATS_MOCIO, ESTAT_MOCIO_LABEL, type MocioLlista } from "@/lib/municipi-mocions-api";
import { ErrorCarrega, ResultatXip } from "@/components/municipi/coneixement/ui";
import { useMocions } from "./useMocions";
import { EstatMocioXip, PreparacioSubnav, Probabilitat, StepperCompacte, TerminiXip, termini, terminiActiu, useAra } from "./ui";
import { NovaMocioModal } from "./NovaMocioModal";
import { ConfigMocionsModal } from "./ConfigMocionsModal";

const TANCADES = new Set(["DEBATUDA", "RETIRADA", "DESCARTADA"]);

export function MocionsLlista() {
  const { nom, can } = useMunicipi();
  const potEditar = can("preparacio", "EDIT");
  const params = useSearchParams();
  const [estat, setEstat] = useState<string>("");
  const [preparacioId, setPreparacioId] = useState<string>("");
  const q = useMocions({ estat: estat || null, preparacioId: preparacioId || null });
  const preps = usePreparacions();
  const [nova, setNova] = useState(false);
  const [config, setConfig] = useState(false);
  const ara = useAra();

  // Enllaç directe «crear una moció per a aquest ple» (?nova=1&preparacioId=…)
  const prepNova = params.get("preparacioId");
  useEffect(() => {
    if (params.get("nova") === "1" && potEditar) setNova(true);
  }, [params, potEditar]);

  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const { actives, tancades, urgents, generant } = useMemo(() => {
    const act = items
      .filter((m) => !TANCADES.has(m.estat))
      .sort((a, b) => (a.dataLimit ?? a.dataPle ?? "9999").localeCompare(b.dataLimit ?? b.dataPle ?? "9999") || b.updatedAt.localeCompare(a.updatedAt));
    const tan = items.filter((m) => TANCADES.has(m.estat)).sort((a, b) => (b.dataPle ?? b.updatedAt).localeCompare(a.dataPle ?? a.updatedAt));
    const urg = act.filter((m) => {
      const t = terminiActiu(m.estat) ? termini(m.dataLimit, ara) : null;
      return t && (t.estat === "urgent" || t.estat === "vencut");
    }).length;
    return { actives: act, tancades: tan, urgents: urg, generant: items.filter((m) => m.iaEstat === "PROCESSANT").length };
  }, [items, ara]);
  const ambFiltres = !!estat || !!preparacioId;

  return (
    <div className="max-w-5xl space-y-16">
      <PreparacioSubnav />
      <HeroCard
        icon={<Gavel size={20} />}
        titleAs="h2"
        eyebrow="Preparar el ple · Mocions"
        title="Les nostres mocions, de la idea al ple"
        subtitle={<>{nom} · Redacció amb IA, anàlisi de viabilitat i de vots, argumentari, comunicació i resultat</>}
        right={
          <div className="flex flex-wrap gap-8 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setConfig(true)}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-6 h-[34px] px-14 rounded-small border border-white/25 bg-white/10 text-[13px] font-semibold text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <Settings2 size={14} aria-hidden /> Configuració
            </button>
            {potEditar && items.length > 0 && (
              <ActionButton variant="secondary" onClick={() => setNova(true)} className="flex-1 sm:flex-none">
                <Plus size={14} aria-hidden /> Nova moció
              </ActionButton>
            )}
          </div>
        }
      />

      {(items.length > 0 || ambFiltres) && (
        <div className="flex flex-wrap items-center gap-8">
          <label>
            <span className="sr-only">Estat</span>
            <select value={estat} onChange={(e) => setEstat(e.target.value)} className={`${controlCls} h-[34px] text-[12px] w-auto pr-28`}>
              <option value="">Tots els estats</option>
              {ESTATS_MOCIO.map((e) => (
                <option key={e} value={e}>
                  {ESTAT_MOCIO_LABEL[e]}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0">
            <span className="sr-only">Ple</span>
            <select value={preparacioId} onChange={(e) => setPreparacioId(e.target.value)} className={`${controlCls} h-[34px] text-[12px] w-auto max-w-[260px] pr-28`}>
              <option value="">Tots els plens</option>
              {(preps.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.titol}
                </option>
              ))}
            </select>
          </label>
          {ambFiltres && (
            <ToolButton
              onClick={() => {
                setEstat("");
                setPreparacioId("");
              }}
            >
              <X size={12} aria-hidden /> Treu els filtres
            </ToolButton>
          )}
          <span className="flex-1" />
          <p className="flex flex-wrap items-center gap-x-12 gap-y-4 text-[12px] text-text-secondary" aria-live="polite">
            <span>
              <strong className="text-text-primary tabular-nums">{actives.length}</strong> {actives.length === 1 ? "activa" : "actives"}
            </span>
            {urgents > 0 && (
              <span className="inline-flex items-center gap-4 font-semibold text-amber-800">
                <AlertTriangle size={12} aria-hidden /> {urgents} amb el termini a punt de vèncer
              </span>
            )}
            {generant > 0 && (
              <span className="inline-flex items-center gap-4 text-indigo-800">
                <Loader2 size={12} className="animate-spin motion-reduce:animate-none" aria-hidden /> IA treballant en {generant}
              </span>
            )}
          </p>
        </div>
      )}

      {q.isLoading ? (
        <ul className="space-y-8" aria-busy="true" aria-label="Carregant les mocions">
          {[0, 1, 2].map((i) => (
            <li key={i} className="rounded-card border border-border bg-surface shadow-card p-14 space-y-8">
              <div className="flex gap-6">
                <Skeleton className="w-[90px] h-[18px] rounded-pill" />
                <Skeleton className="w-[70px] h-[6px] mt-6" />
              </div>
              <Skeleton className="w-2/3 h-[18px]" />
              <Skeleton className="w-1/3 h-[14px]" />
            </li>
          ))}
        </ul>
      ) : q.isError ? (
        <ErrorCarrega text="No s'han pogut carregar les mocions" error={q.error} onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        ambFiltres ? (
          <div className="rounded-card border border-border bg-surface shadow-card">
            <EmptyState compact icon={<Gavel size={18} />} title="Cap moció amb aquests filtres" />
          </div>
        ) : (
          <EstatBuit potEditar={potEditar} onNova={() => setNova(true)} />
        )
      ) : (
        <div className="space-y-16">
          {actives.length > 0 && (
            <section aria-labelledby="mocions-actives" className="space-y-8">
              <h3 id="mocions-actives" className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
                En preparació
              </h3>
              <ul className="space-y-8">
                {actives.map((m) => (
                  <li key={m.id}>
                    <TargetaMocio m={m} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {tancades.length > 0 && (
            <section aria-labelledby="mocions-tancades" className="space-y-8">
              <h3 id="mocions-tancades" className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
                Debatudes, retirades i descartades
              </h3>
              <ul className="space-y-8">
                {tancades.map((m) => (
                  <li key={m.id}>
                    <TargetaMocio m={m} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {potEditar && <NovaMocioModal open={nova} onClose={() => setNova(false)} preparacioId={prepNova} />}
      <ConfigMocionsModal open={config} onClose={() => setConfig(false)} potEditar={potEditar} />
    </div>
  );
}

function TargetaMocio({ m }: { m: MocioLlista }) {
  const { basePath } = useMunicipi();
  const tancada = TANCADES.has(m.estat);
  return (
    <Link
      href={`${basePath}/preparacio/mocions/${encodeURIComponent(m.id)}`}
      className={`group block rounded-card border border-border bg-surface shadow-card px-14 py-12 transition-shadow hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${tancada ? "opacity-80" : ""}`}
    >
      <div className="flex flex-col md:flex-row md:items-center gap-10">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-6">
            <EstatMocioXip estat={m.estat} />
            <StepperCompacte estat={m.estat} />
            {m.tipus !== "ORDINARIA" && <span className="text-[10px] font-semibold text-text-secondary px-6 py-[1px] rounded-pill border border-border bg-background">{TIPUS_MOCIO_LABEL[m.tipus]}</span>}
            {m.iaEstat === "PROCESSANT" && (
              <span className="inline-flex items-center gap-4 text-[10px] font-semibold text-indigo-700 px-6 py-[1px] rounded-pill border border-indigo-200 bg-indigo-50">
                <span className="w-[6px] h-[6px] rounded-full bg-indigo-500 animate-pulse motion-reduce:animate-none" aria-hidden /> IA treballant
              </span>
            )}
            {m.iaEstat === "ERROR" && <span className="text-[10px] font-semibold text-red-700 px-6 py-[1px] rounded-pill border border-red-200 bg-red-50">Error d&apos;IA</span>}
          </div>
          <h3 className="mt-6 text-[15px] font-semibold text-text-primary leading-snug group-hover:text-brand break-words">{m.titol}</h3>
          <p className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 text-[12px] text-text-secondary">
            {m.dataPle ? (
              <span className="inline-flex items-center gap-4">
                <CalendarDays size={12} className="text-text-tertiary" aria-hidden /> Ple del {dataCurta(m.dataPle)}
              </span>
            ) : (
              <span className="text-text-tertiary">Sense data del ple</span>
            )}
            {m.preparacioTitol && <span className="truncate max-w-[220px]">· {m.preparacioTitol}</span>}
            {m.tema && <span>· {m.tema}</span>}
          </p>
          <p className="mt-6 flex flex-wrap items-center gap-x-12 gap-y-2 text-[11px] text-text-tertiary">
            <span className="inline-flex items-center gap-4">
              <Target size={11} aria-hidden /> {m.nAcords} {m.nAcords === 1 ? "acord" : "acords"}
            </span>
            <span className="inline-flex items-center gap-4">
              <FileText size={11} aria-hidden /> {m.nContext} {m.nContext === 1 ? "font de context" : "fonts de context"}
            </span>
            {m.teAnalisi && (
              <span className="inline-flex items-center gap-4">
                <Sparkles size={11} aria-hidden /> Analitzada
              </span>
            )}
            <span>
              Actualitzada {tempsRelatiu(m.updatedAt)}
              {m.autorNom ? ` · ${m.autorNom}` : ""}
            </span>
          </p>
        </div>
        <div className="flex md:flex-col md:items-end flex-wrap items-center gap-8 md:shrink-0 md:min-w-[170px]">
          {m.resultat && m.resultat !== "PENDENT" ? <ResultatXip resultat={m.resultat} /> : <TerminiXip dataLimit={m.dataLimit} actiu={terminiActiu(m.estat)} />}
          {m.probabilitatAprovacio != null && !tancada && <Probabilitat valor={m.probabilitatAprovacio} />}
        </div>
      </div>
    </Link>
  );
}

function EstatBuit({ potEditar, onNova }: { potEditar: boolean; onNova: () => void }) {
  const passos = [
    { titol: "Idea i context", text: "Explica què vols aconseguir i afegeix-hi material: dades, normativa, mocions semblants de l'arxiu." },
    { titol: "Redacció amb IA", text: "Exposició de motius i acords amb el format del ROM, amb versions i comparació de canvis." },
    { titol: "Anàlisi i previsió", text: "Competència municipal, viabilitat jurídica, cost, previsió de vot de cada grup i esmenes probables." },
    { titol: "Al ple i a la premsa", text: "Argumentari, intervenció cronometrada, rèpliques, nota de premsa i posts. Després, el resultat a l'arxiu." },
  ];
  return (
    <div className="rounded-card border border-border bg-surface shadow-card">
      <EmptyState
        icon={<Gavel size={20} />}
        title="Encara no prepares cap moció"
        text="Aquí redactareu les mocions del grup i les deixareu llestes per registrar, amb tot el que cal per defensar-les al ple."
        action={
          potEditar ? (
            <ActionButton onClick={onNova}>
              <Plus size={14} aria-hidden /> Nova moció
            </ActionButton>
          ) : (
            <p className="text-[12px] text-text-tertiary">El teu rol només permet consultar les mocions.</p>
          )
        }
      />
      <ol className="grid gap-12 sm:grid-cols-2 lg:grid-cols-4 border-t border-border p-16">
        {passos.map(({ titol, text }, i) => (
          <li key={titol} className="flex gap-10">
            <span className="w-[28px] h-[28px] shrink-0 rounded-full bg-brand-light text-brand text-[12px] font-bold flex items-center justify-center" aria-hidden>
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-text-primary">{titol}</p>
              <p className="text-[12px] text-text-secondary leading-relaxed mt-2">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

