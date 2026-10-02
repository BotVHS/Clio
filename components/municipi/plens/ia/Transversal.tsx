"use client";

/** Anàlisi transversal vigent del municipi (fase 2), o com obtenir-ne una. */

import { Layers } from "lucide-react";
import { AnalisiRefsProvider, ErrorCarrega, SkeletonTargetes, dataCurta, useMulti, type AnalisiRefs } from "./comu";
import { AnalisiMultiVista } from "./AnalisiMultiVista";
import { McpGuia } from "./McpGuia";
import { tempsRelatiu } from "../ui";
import { useMemo } from "react";

export function Transversal({ refsBase, onVeuProposta }: { refsBase: Omit<AnalisiRefs, "dataRef" | "pleId">; onVeuProposta: (id: string) => void }) {
  const q = useMulti();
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
          <p className="text-[12px] text-text-secondary max-w-[460px]">
            Compara diversos plens: com evoluciona el posicionament de cada grup, amb qui coincideix en les votacions, aliances, canvis de vot, temes recurrents i una
            cronologia del mandat.
          </p>
        </div>
        <McpGuia fase="MULTI" />
      </div>
    );
  }

  return (
    <AnalisiRefsProvider value={refs}>
      <div className="space-y-12">
        <p className="flex flex-wrap items-center gap-x-8 gap-y-4 text-[12px] text-text-secondary">
          <span>
            Anàlisi vigent{d.acceptadaAt ? <> acceptada el {dataCurta(d.acceptadaAt)} ({tempsRelatiu(d.acceptadaAt)})</> : null}. Generada amb IA: revisa-la abans de citar-la.
          </span>
          {d.propostaId && (
            <button type="button" onClick={() => onVeuProposta(d.propostaId!)} className="min-h-[32px] font-medium text-brand underline underline-offset-2 hover:text-brand-hover">
              Veure la proposta original
            </button>
          )}
        </p>
        <AnalisiMultiVista analisi={d.vigent} />
      </div>
    </AnalisiRefsProvider>
  );
}
