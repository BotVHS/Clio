"use client";

/**
 * Targeta «Sincronitzacions» de l'Inici: estat real de cada font registrada
 * (lib/parlament-sync-fonts.ts) amb la darrera execució i un enllaç a la
 * pantalla de Sincronització.
 */

import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { useParlament } from "../ParlamentContext";
import { ErrorState, SectionCard } from "../ui";
import { SyncCompactList } from "../ui/viz";
import { useSincronitzacio } from "./SincronitzacioPanel";

export function SincronitzacionsCard() {
  const { apiBase, basePath, can } = useParlament();
  const pot = can("sincronitzacio") || can("iniciatives") || can("composicio");
  const q = useSincronitzacio(apiBase, pot);

  return (
    <SectionCard
      title="Sincronitzacions"
      icon={<RefreshCw size={15} />}
      description="Fonts de dades de parlament.cat i el seu estat."
      actions={
        can("sincronitzacio") ? (
          <Link href={`${basePath}/sincronitzacio`} className="inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:text-brand-hover hover:underline underline-offset-2">
            Veure-les <ArrowRight size={13} aria-hidden />
          </Link>
        ) : undefined
      }
    >
      {!pot ? (
        <p className="text-[12px] text-text-secondary">El teu rol no permet veure l&apos;estat de les fonts.</p>
      ) : q.isError ? (
        <ErrorState compact title="No s'ha pogut carregar l'estat" onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <div className="h-[96px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Carregant" />
      ) : (
        <SyncCompactList
          fonts={q.data.fonts.map((f) => {
            const exec = q.data.historial.filter((h) => h.font === f.clau);
            if (f.darrera && !exec.some((h) => h.id === f.darrera?.id)) exec.push(f.darrera);
            return {
              clau: f.clau,
              titol: f.titol,
              cadencia: f.cadencia,
              historial: exec.map((h) => ({ id: h.id, inici: h.inici, fi: h.fi, estat: h.estat, duradaMs: h.durada, creats: h.creats, actualitzats: h.actualitzats, errors: h.errors, error: h.error })),
            };
          })}
        />
      )}
    </SectionCard>
  );
}
