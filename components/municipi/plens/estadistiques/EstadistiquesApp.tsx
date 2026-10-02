"use client";

/**
 * Pestanya «Estadístiques» dels plens: qui parla, quant, quan i amb qui, a
 * partir de tots els plens transcrits. Els càlculs són a
 * lib/municipi-plens-stats.ts; aquí només hi ha estat (filtre, pestanya) i pintura.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BarChart3, RotateCcw, Users } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { Skeleton } from "@/components/ui/Skeleton";
import { ActionButton, EmptyState, HeroCard } from "@/components/municipi/tauler/ui";
import { FILTRE_PER_DEFECTE, calcularEstadistiques, construirContext, filtreActiu, formatHores, type FiltreEstadistiques } from "@/lib/municipi-plens-stats";
import { tempsRelatiu } from "../ui";
import { useEstadistiquesDataset, type SeccioProps } from "./comu";
import { FiltresBar } from "./Filtres";
import { SeccioResum } from "./SeccioResum";
import { SeccioRegidors } from "./SeccioRegidors";
import { SeccioGrups } from "./SeccioGrups";
import { SeccioEvolucio } from "./SeccioEvolucio";
import { SeccioDinamiques } from "./SeccioDinamiques";
import { SeccioDades } from "./SeccioDades";
import { SeccioIA } from "./SeccioIA";

type Vista = "resum" | "regidors" | "grups" | "evolucio" | "dinamiques" | "dades" | "ia";

const VISTES: { id: Vista; label: string }[] = [
  { id: "resum", label: "Resum" },
  { id: "regidors", label: "Regidors" },
  { id: "grups", label: "Grups" },
  { id: "evolucio", label: "Evolució" },
  { id: "dinamiques", label: "Dinàmiques" },
  { id: "dades", label: "Dades" },
  { id: "ia", label: "IA" },
];

const CLAU_VISTA = "clio-plens-estadistiques-vista";

export function EstadistiquesApp() {
  const { nom, basePath, can } = useMunicipi();
  const { data, isLoading, isError, error, refetch, isFetching } = useEstadistiquesDataset();
  const [filtre, setFiltre] = useState<FiltreEstadistiques>(FILTRE_PER_DEFECTE);
  const [vista, setVistaState] = useState<Vista>("resum");

  useEffect(() => {
    try {
      const v = localStorage.getItem(CLAU_VISTA) as Vista | null;
      if (v && VISTES.some((x) => x.id === v)) setVistaState(v);
    } catch {
      /* sense emmagatzematge */
    }
  }, []);
  const setVista = (v: Vista) => {
    setVistaState(v);
    try {
      localStorage.setItem(CLAU_VISTA, v);
    } catch {
      /* sense emmagatzematge */
    }
  };

  const ctx = useMemo(() => (data ? construirContext(data) : null), [data]);
  const st = useMemo(() => (data && ctx ? calcularEstadistiques(data, filtre, ctx) : null), [data, filtre, ctx]);

  const hero = (
    <HeroCard
      icon={<BarChart3 size={20} />}
      titleAs="h2"
      title="Estadístiques dels plens"
      subtitle={<>{nom} · Qui parla, quant i quan, a partir de les transcripcions{data ? ` · actualitzat ${tempsRelatiu(data.generatAt)}` : ""}</>}
      right={
        st ? (
          <div className="hidden sm:flex flex-col items-end">
            <span className="text-[26px] font-bold text-white leading-none tabular-nums">{formatHores(st.kpis.segonsPlens)} h</span>
            <span className="text-[10px] text-white/70 uppercase tracking-wider mt-4">de ple analitzades</span>
          </div>
        ) : null
      }
    />
  );

  if (isLoading) {
    return (
      <div className="max-w-6xl space-y-16" aria-busy="true" aria-label="Carregant estadístiques">
        {hero}
        <Skeleton className="h-[52px] w-full rounded-card" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-10">
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[84px] rounded-card" />)}
        </div>
        <Skeleton className="h-[160px] w-full rounded-card" />
        <Skeleton className="h-[260px] w-full rounded-card" />
      </div>
    );
  }

  if (isError || !data || !st || !ctx) {
    return (
      <div className="max-w-6xl space-y-16">
        {hero}
        <EmptyState
          className="border border-red-200 rounded-card bg-red-50/40"
          icon={<AlertTriangle size={20} className="text-red-500" />}
          title="No s'han pogut carregar les estadístiques"
          text={error instanceof Error ? error.message : undefined}
          action={
            <ActionButton variant="secondary" size="sm" onClick={() => refetch()} loading={isFetching}>
              <RotateCcw size={13} /> Torna-ho a provar
            </ActionButton>
          }
        />
      </div>
    );
  }

  if (data.plens.length === 0) {
    return (
      <div className="max-w-6xl space-y-16">
        {hero}
        <EmptyState
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<BarChart3 size={20} />}
          title="Encara no hi ha cap ple transcrit"
          text="Les estadístiques es calculen a partir dels plens amb la transcripció completada. Afegeix vídeos de plens i, quan acabin, apareixeran aquí."
          action={
            <Link href={`${basePath}/plens/llista`} className="text-[12px] font-semibold text-brand hover:underline">
              Ves a la llista de plens
            </Link>
          }
        />
      </div>
    );
  }

  const senseRegidors = data.regidors.length === 0;
  const props: SeccioProps = { st, dataset: data, basePath, filtre, setFiltre };

  return (
    <div className="max-w-6xl space-y-16">
      {hero}

      {senseRegidors && (
        <div role="note" className="flex flex-wrap items-center gap-10 rounded-card border border-sky-200 bg-sky-50 px-14 py-12 text-[12px] text-sky-900">
          <Users size={16} className="text-sky-600 shrink-0" aria-hidden />
          <p className="flex-1 min-w-[200px]">
            <span className="font-semibold">Encara no hi ha grups ni regidors definits.</span> Sense ells només es poden mostrar les xifres globals: tot el temps
            surt com a no identificat.
          </p>
          {can("plens", "EDIT") && (
            <Link href={`${basePath}/plens/grups`} className="font-semibold text-sky-800 underline underline-offset-2">
              Defineix els grups municipals
            </Link>
          )}
        </div>
      )}

      <FiltresBar dataset={data} ctx={ctx} filtre={filtre} setFiltre={setFiltre} nPlensSeleccionats={st.kpis.plens} sensePeriodeExclosos={st.qualitat.sensePeriodeExclosos} />

      <div role="tablist" aria-label="Seccions de les estadístiques" className="flex gap-2 overflow-x-auto hide-scrollbar border-b border-border -mx-16 px-16 sm:mx-0 sm:px-0">
        {VISTES.map((v) => (
          <button
            key={v.id}
            id={`est-tab-${v.id}`}
            type="button"
            role="tab"
            aria-selected={vista === v.id}
            aria-controls={`est-panel-${v.id}`}
            onClick={() => setVista(v.id)}
            className={`relative h-[38px] px-12 text-[13px] font-medium whitespace-nowrap transition-colors ${
              vista === v.id ? "text-brand" : "text-text-secondary hover:text-text-primary"
            }`}
          >
            {v.label}
            {v.id === "ia" && !data.plens.some((p) => p.analisi) && <span className="ml-4 text-[9px] font-bold uppercase text-brand/70">Aviat</span>}
            {v.id === "dades" && st.qualitat.pctNoIdentificat >= 20 && <span className="ml-4 inline-block w-[6px] h-[6px] rounded-full bg-amber-500 align-middle" aria-label="(dades parcials)" />}
            {vista === v.id && <span className="absolute left-8 right-8 -bottom-[1px] h-[2px] rounded-full bg-brand" aria-hidden />}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`est-panel-${vista}`} aria-labelledby={`est-tab-${vista}`}>
        {st.kpis.plens === 0 ? (
          <EmptyState
            compact
            className="border border-dashed border-border rounded-card bg-surface"
            icon={<BarChart3 size={18} />}
            title="Cap ple coincideix amb els filtres"
            text={
              filtre.desde || filtre.fins
                ? `Els plens es filtren pel mes/any al qual corresponen, no per la data de celebració.${st.qualitat.sensePeriodeExclosos ? ` ${st.qualitat.sensePeriodeExclosos} plens sense període no poden entrar en cap rang.` : ""}`
                : undefined
            }
            action={
              filtreActiu(filtre) ? (
                <ActionButton variant="ghost" size="sm" onClick={() => setFiltre(FILTRE_PER_DEFECTE)}>
                  Restableix els filtres
                </ActionButton>
              ) : undefined
            }
          />
        ) : vista === "resum" ? (
          <SeccioResum {...props} onVeureDades={() => setVista("dades")} />
        ) : vista === "regidors" ? (
          <SeccioRegidors {...props} />
        ) : vista === "grups" ? (
          <SeccioGrups {...props} />
        ) : vista === "evolucio" ? (
          <SeccioEvolucio {...props} />
        ) : vista === "dinamiques" ? (
          <SeccioDinamiques {...props} />
        ) : vista === "dades" ? (
          <SeccioDades {...props} />
        ) : (
          <SeccioIA {...props} />
        )}
      </div>
    </div>
  );
}
