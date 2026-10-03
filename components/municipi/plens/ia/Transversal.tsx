"use client";

/**
 * Anàlisi transversal del municipi (fase 2): tauler de dades evolutiu.
 *
 * Combina la darrera versió acceptada de la IA (judici: verificació de fets,
 * contradiccions, estratègia...) amb els indicadors que Clio calcula en
 * directe a partir de totes les anàlisis de ple acceptades, i compara cada
 * versió amb l'anterior. Peces a ./transversal/.
 */

import { useMemo, useState } from "react";
import { BarChart3, ClipboardList, History, Layers, ListTree, MessageSquareWarning, Scale, Target, Users, Vote } from "lucide-react";
import { AnalisiRefsProvider, ErrorCarrega, SkeletonTargetes, useMulti, type AnalisiRefs } from "./comu";
import { McpGuia } from "./McpGuia";
import { Pestanyes } from "./transversal/grafics";
import { Capcalera } from "./transversal/Capcalera";
import { TabResum } from "./transversal/TabResum";
import { TabFets } from "./transversal/TabFets";
import { TabGrups } from "./transversal/TabGrups";
import { TabVotacions } from "./transversal/TabVotacions";
import { TabTemes } from "./transversal/TabTemes";
import { TabCompromisos } from "./transversal/TabCompromisos";
import { TabEstrategia } from "./transversal/TabEstrategia";
import { TabHistorial } from "./transversal/TabHistorial";
import { TabContext } from "./transversal/TabContext";

type Tab = "resum" | "fets" | "grups" | "votacions" | "temes" | "compromisos" | "estrategia" | "historial" | "context";

export function Transversal({
  refsBase,
  onVeuProposta,
  onObreCompromis,
}: {
  refsBase: Omit<AnalisiRefs, "dataRef" | "pleId">;
  onVeuProposta: (id: string) => void;
  /** Obre un compromís (o la llista, amb null) a la secció Compromisos */
  onObreCompromis: (id: string | null) => void;
}) {
  const [versio, setVersio] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("resum");
  const q = useMulti(versio);
  const refs: AnalisiRefs = useMemo(() => ({ ...refsBase, dataRef: null, pleId: null }), [refsBase]);

  if (q.isLoading) return <SkeletonTargetes n={3} alt={140} />;
  if (q.isError) return <ErrorCarrega error={q.error} onRetry={() => q.refetch()} loading={q.isFetching} titol="No s'ha pogut carregar l'anàlisi transversal" />;

  const d = q.data;
  if (!d?.vigent) {
    return (
      <div className="bg-surface border border-dashed border-border rounded-card px-16 py-24 sm:py-32">
        <div className="flex flex-col items-center text-center gap-8 mb-16">
          <span className="w-[48px] h-[48px] rounded-full bg-violet-50 border border-violet-200 flex items-center justify-center text-violet-700">
            <Layers size={20} aria-hidden />
          </span>
          <p className="text-[14px] font-semibold text-text-primary">Encara no hi ha cap anàlisi transversal</p>
          <p className="text-[12px] text-text-secondary max-w-[500px]">
            Un tauler que evoluciona amb cada ple: verificació de fets, contradiccions, coincidències de vot, cohesió dels grups, compromisos, oportunitats i
            vulnerabilitats del nostre grup. Clio en calcula els números; la IA hi aporta el judici.
          </p>
          {d && d.calcul.plens.length > 0 && (
            <p className="text-[12px] text-text-tertiary">
              Ja hi ha {d.calcul.plens.length === 1 ? "1 ple analitzat" : `${d.calcul.plens.length} plens analitzats`} per començar.
            </p>
          )}
        </div>
        <McpGuia fase="MULTI" />
      </div>
    );
  }

  const a = d.vigent;
  const pestanyes: Array<{ id: Tab; label: string; n?: number; icon: React.ReactNode }> = [
    { id: "resum", label: "Resum", icon: <BarChart3 size={13} aria-hidden /> },
    { id: "fets", label: "Verificació de fets", n: a.verificacions.length, icon: <MessageSquareWarning size={13} aria-hidden /> },
    { id: "grups", label: "Grups i regidors", icon: <Users size={13} aria-hidden /> },
    { id: "votacions", label: "Votacions", icon: <Vote size={13} aria-hidden /> },
    { id: "temes", label: "Temes", icon: <Scale size={13} aria-hidden /> },
    { id: "compromisos", label: "Compromisos", n: d.calcul.balancCompromisos.vencuts.length, icon: <ClipboardList size={13} aria-hidden /> },
    { id: "estrategia", label: "Estratègia", n: a.oportunitats.length, icon: <Target size={13} aria-hidden /> },
    { id: "historial", label: "Historial", n: d.versions.length, icon: <History size={13} aria-hidden /> },
    { id: "context", label: "Context", icon: <ListTree size={13} aria-hidden /> },
  ];

  return (
    <AnalisiRefsProvider value={refs}>
      <div className="space-y-14" aria-busy={q.isFetching || undefined}>
        <Capcalera d={d} onVersio={setVersio} onVeuProposta={onVeuProposta} />
        <Pestanyes items={pestanyes} actiu={tab} onCanvia={setTab} label="Seccions de l'anàlisi transversal" idBase="tv" />
        <div id="tv-panell" role="tabpanel" aria-labelledby={`tv-tab-${tab}`} className="space-y-12">
          {tab === "resum" && <TabResum d={d} onTab={(t) => setTab(t as Tab)} />}
          {tab === "fets" && <TabFets d={d} />}
          {tab === "grups" && <TabGrups d={d} />}
          {tab === "votacions" && <TabVotacions d={d} />}
          {tab === "temes" && <TabTemes d={d} />}
          {tab === "compromisos" && <TabCompromisos d={d} onObreCompromis={onObreCompromis} />}
          {tab === "estrategia" && <TabEstrategia d={d} />}
          {tab === "historial" && <TabHistorial d={d} onVersio={setVersio} />}
          {tab === "context" && <TabContext d={d} />}
        </div>
      </div>
    </AnalisiRefsProvider>
  );
}
