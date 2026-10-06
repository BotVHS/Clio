"use client";

/**
 * Targeta «Sincronitzacions» de l'Inici: estat real de cada font registrada
 * (lib/parlament-sync-fonts.ts) amb la darrera execució i un enllaç a la
 * pantalla de Sincronització.
 */

import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { ESTAT_SYNC_LABELS } from "@/lib/parlament-sync-tipus";
import { useParlament } from "../ParlamentContext";
import { ErrorState, SectionCard, StatusDot } from "../ui";
import { TO_ESTAT, quanFa, useSincronitzacio } from "./SincronitzacioPanel";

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
        <ul className="divide-y divide-border -my-4">
          {q.data.fonts.map((f) => {
            const d = f.darrera;
            return (
              <li key={f.clau} className="flex items-center gap-10 py-10">
                <span className="w-[30px] h-[30px] rounded-small bg-background border border-border flex items-center justify-center text-text-tertiary shrink-0" aria-hidden>
                  <RefreshCw size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-text-primary truncate">{f.titol}</span>
                  <span className="block text-[11px] text-text-tertiary truncate">
                    {d ? `${quanFa(d.inici)}${d.estat !== "EN_CURS" ? ` · ${d.creats} nous, ${d.actualitzats} actualitzats` : ""}` : "Encara no s'ha executat"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-6 text-[12px] text-text-secondary whitespace-nowrap">
                  <StatusDot tone={d ? TO_ESTAT[d.estat] : "neutral"} /> {d ? ESTAT_SYNC_LABELS[d.estat] : "Pendent"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}
