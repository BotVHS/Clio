"use client";

/**
 * Resultats de la cerca ràpida (semàntica + literal, sense LLM):
 * GET {apiBase}/plens/cerca?q=... amb antirebot i cancel·lació de les
 * consultes desfasades (React Query passa el `signal` al fetch).
 */

import { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, DatabaseZap, Info, RotateCcw, SearchX } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, EmptyState } from "@/components/municipi/tauler/ui";
import { termesConsulta, type CercaRapidaResponse, type IndexarResponse } from "@/lib/municipi-plens-cerca";
import { plensFetch } from "../usePlens";
import type { GrupsIndex } from "../useGrups";
import { HitCard, HitSkeleton, contextPle } from "./HitCard";
import { agrupaPerPle, urlCercaRapida, type FiltresCerca } from "./model";

export const LONGITUD_MINIMA = 2;

export function cercaKey(slug: string) {
  return ["municipi-plens-cerca", slug] as const;
}

export function useCercaRapida(q: string, filtres: FiltresCerca) {
  const { slug, apiBase } = useMunicipi();
  const query = q.trim();
  return useQuery({
    queryKey: [...cercaKey(slug), query, filtres],
    queryFn: ({ signal }) => plensFetch<CercaRapidaResponse>(urlCercaRapida(apiBase, query, filtres), { signal }),
    enabled: query.length >= LONGITUD_MINIMA,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    retry: 1,
  });
}

type Ordre = "rellevancia" | "ple";

export function CercaRapidaResultats({
  q,
  filtres,
  grups,
  onNetejaFiltres,
  hiHaFiltres,
}: {
  /** Consulta ja amb antirebot */
  q: string;
  filtres: FiltresCerca;
  grups: GrupsIndex | null;
  onNetejaFiltres: () => void;
  hiHaFiltres: boolean;
}) {
  const { data, isPending, isError, error, refetch, isFetching, isPlaceholderData } = useCercaRapida(q, filtres);
  const [ordre, setOrdre] = useState<Ordre>("rellevancia");
  const termes = useMemo(() => termesConsulta(q), [q]);
  const hits = useMemo(() => [...(data?.hits ?? [])].sort((a, b) => b.score - a.score), [data]);
  const grupsPle = useMemo(() => (ordre === "ple" ? agrupaPerPle(hits) : []), [hits, ordre]);
  const nPlens = useMemo(() => new Set(hits.map((h) => h.pleId).filter(Boolean)).size, [hits]);

  if (isPending) {
    return (
      <div className="space-y-8" aria-busy="true" aria-label="Cercant">
        <HitSkeleton />
        <HitSkeleton />
        <HitSkeleton />
      </div>
    );
  }

  if (isError && !data) {
    return (
      <EmptyState
        className="border border-red-200 rounded-card bg-red-50/40"
        icon={<AlertTriangle size={20} className="text-red-500" />}
        title="No s'ha pogut fer la cerca"
        text={error instanceof Error ? error.message : undefined}
        action={
          <ActionButton variant="secondary" size="sm" onClick={() => refetch()} loading={isFetching}>
            <RotateCcw size={13} /> Torna-ho a provar
          </ActionButton>
        }
      />
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-12">
      <AvisIndex pendents={data.plensSenseIndex} />

      {data.mode === "literal" && (
        <p role="note" className="flex items-start gap-8 rounded-small border border-amber-200 bg-amber-50 px-12 py-8 text-[12px] text-amber-900 leading-relaxed">
          <Info size={14} className="text-amber-600 shrink-0 mt-[1px]" aria-hidden />
          <span>
            <span className="font-semibold">Cerca semàntica no disponible ara mateix.</span> Només es mostren els resultats que contenen les paraules
            exactes.
          </span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-10 gap-y-6 px-2">
        <p className="text-[12px] text-text-secondary tabular-nums" aria-live="polite" role="status">
          <span className="font-semibold text-text-primary">{hits.length}</span> {hits.length === 1 ? "resultat" : "resultats"}
          {nPlens > 0 && <> en {nPlens} {nPlens === 1 ? "ple" : "plens"}</>}
          <span className="text-text-tertiary"> · {data.tookMs} ms</span>
          {isFetching && <span className="sr-only"> · actualitzant</span>}
        </p>
        {hits.length > 1 && (
          <div className="ml-auto inline-flex p-2 rounded-small bg-background border border-border" role="group" aria-label="Ordena els resultats">
            {([
              { id: "rellevancia", label: "Rellevància" },
              { id: "ple", label: "Per ple" },
            ] as const).map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={ordre === o.id}
                onClick={() => setOrdre(o.id)}
                className={`h-[28px] px-10 rounded-[6px] text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                  ordre === o.id ? "bg-surface text-text-primary shadow-card" : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {hits.length === 0 ? (
        <EmptyState
          compact
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<SearchX size={18} />}
          title={`Cap resultat per «${q.trim()}»`}
          text={
            hiHaFiltres
              ? "Prova de treure algun filtre o de fer servir paraules més generals."
              : "Prova amb sinònims o paraules més generals, o fes la pregunta a la Cerca IA."
          }
          action={
            hiHaFiltres ? (
              <ActionButton variant="ghost" size="sm" onClick={onNetejaFiltres}>
                Neteja els filtres
              </ActionButton>
            ) : undefined
          }
        />
      ) : (
        <div className={`transition-opacity motion-reduce:transition-none ${isPlaceholderData ? "opacity-60" : ""}`} aria-busy={isPlaceholderData || undefined}>
          {ordre === "rellevancia" ? (
            <ul className="space-y-8">
              {hits.map((h) => (
                <li key={`${h.tipus}-${h.id}`}>
                  <HitCard hit={h} termes={termes} grups={grups} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-20">
              {grupsPle.map((g) => {
                const primer = g.hits[0];
                const titol = g.pleId ? contextPle(primer) ?? primer.titol : null;
                return (
                  <section key={g.key} aria-label={titol ?? primer.titol} className="space-y-8">
                    {g.pleId && (
                      <h3 className="flex flex-wrap items-baseline gap-x-8 gap-y-2 px-2">
                        <span className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">{titol}</span>
                        {titol !== primer.titol && primer.titol && (
                          <span className="text-[12px] text-text-tertiary truncate max-w-full">{primer.titol}</span>
                        )}
                        <span className="text-[11px] text-text-tertiary tabular-nums">
                          · {g.hits.length} {g.hits.length === 1 ? "coincidència" : "coincidències"}
                        </span>
                      </h3>
                    )}
                    <ul className="space-y-8">
                      {g.hits.map((h) => (
                        <li key={`${h.tipus}-${h.id}`}>
                          <HitCard hit={h} termes={termes} grups={grups} dinsPle={!!g.pleId} />
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Índex de cerca pendent ──────────────────────────────────────────────────

function AvisIndex({ pendents }: { pendents: number }) {
  const { slug, apiBase, can } = useMunicipi();
  const potEditar = can("plens", "EDIT");
  const qc = useQueryClient();
  const { success: toastOk, error: toastError } = useToast();
  const [encuats, setEncuats] = useState<number | null>(null);

  const indexa = useMutation({
    mutationFn: () => plensFetch<IndexarResponse>(`${apiBase}/plens/cerca/index`, { method: "POST" }),
    onSuccess: (r) => {
      setEncuats(r.encuats);
      toastOk(r.encuats === 0 ? "L'índex ja està al dia" : r.encuats === 1 ? "1 ple encuat" : `${r.encuats} plens encuats`);
      // Quan acabi, la propera cerca ja ho reflectirà
      setTimeout(() => qc.invalidateQueries({ queryKey: cercaKey(slug) }), 15_000);
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut generar l'índex"),
  });

  if (pendents <= 0) return null;

  if (encuats !== null) {
    return (
      <p role="status" className="flex items-start gap-8 rounded-small border border-sky-200 bg-sky-50 px-12 py-8 text-[12px] text-sky-900 leading-relaxed">
        <DatabaseZap size={14} className="text-sky-600 shrink-0 mt-[1px]" aria-hidden />
        S&apos;està generant l&apos;índex de cerca ({encuats} {encuats === 1 ? "ple" : "plens"}). Els resultats es completaran en uns minuts.
      </p>
    );
  }

  const text = pendents === 1 ? "1 ple transcrit encara no té índex de cerca" : `${pendents} plens transcrits encara no tenen índex de cerca`;

  if (!potEditar) {
    return (
      <p role="note" className="flex items-start gap-8 px-2 text-[12px] text-text-tertiary leading-relaxed">
        <Info size={13} className="shrink-0 mt-[2px]" aria-hidden />
        {text}: només s&apos;hi troben coincidències literals.
      </p>
    );
  }

  return (
    <div role="note" className="flex flex-col sm:flex-row sm:items-center gap-10 rounded-card border border-amber-200 bg-amber-50 px-14 py-12">
      <DatabaseZap size={16} className="hidden sm:block text-amber-600 shrink-0" aria-hidden />
      <div className="flex-1 min-w-0 text-[12px] text-amber-900 leading-relaxed">
        <p className="text-[13px] font-semibold">{text}</p>
        <p className="mt-2">Sense índex només s&apos;hi troben les paraules exactes. Genera&apos;l perquè també apareguin per significat.</p>
      </div>
      <ActionButton size="sm" variant="secondary" onClick={() => indexa.mutate()} loading={indexa.isPending} className="self-start sm:self-center h-[32px]">
        {!indexa.isPending && <DatabaseZap size={12} aria-hidden />} Genera l&apos;índex de cerca
      </ActionButton>
    </div>
  );
}
