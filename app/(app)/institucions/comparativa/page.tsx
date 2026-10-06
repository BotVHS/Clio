"use client";

import Link from "next/link";
import { Columns3 } from "lucide-react";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import { useComparativa, type FilaComparativa } from "@/lib/institucions-hooks";
import { euro } from "@/components/institucions/format";
import { ComparisonBars, EmptyState, InstitucioLogo, SectionCard, Skeleton } from "@/components/institucions/ui";

type Indicador = { label: string; valor: (f: FilaComparativa) => string; num?: (f: FilaComparativa) => number | null; ajuda?: string };

const INDICADORS: Indicador[] = [
  { label: "Població", valor: (f) => f.poblacio?.toLocaleString("ca-ES") ?? "—", num: (f) => f.poblacio },
  { label: "Pressupost de despeses", valor: (f) => (f.pressupost ? `${euro(f.pressupost.total, true)} (${f.pressupost.any})` : "—"), num: (f) => f.pressupost?.total ?? null },
  { label: "Pressupost per habitant", valor: (f) => (f.pressupost?.perHabitant ? euro(f.pressupost.perHabitant) : "—"), num: (f) => f.pressupost?.perHabitant ?? null },
  { label: "Execució (liquidat / aprovat)", valor: (f) => (f.execucio?.pct ? `${f.execucio.pct}% (${f.execucio.any})` : "—"), num: (f) => f.execucio?.pct ?? null },
  { label: "Contractes adjudicats", valor: (f) => f.contractes.n.toLocaleString("ca-ES"), num: (f) => f.contractes.n },
  { label: "Import adjudicat", valor: (f) => euro(f.contractes.import, true), num: (f) => f.contractes.import },
  { label: "% contractes menors", valor: (f) => `${f.contractes.pctMenors}%`, num: (f) => f.contractes.pctMenors, ajuda: "Sobre el nombre de contractes adjudicats" },
  { label: "Adjudicacions amb una sola oferta", valor: (f) => f.contractes.unaOferta.toLocaleString("ca-ES"), num: (f) => f.contractes.unaOferta },
  { label: "Concentració top 3 proveïdors", valor: (f) => `${f.contractes.concentracioTop3}%`, num: (f) => f.contractes.concentracioTop3 },
  { label: "Principal proveïdor", valor: (f) => (f.contractes.topProveidor ? `${f.contractes.topProveidor.nom} (${euro(f.contractes.topProveidor.import, true)})` : "—") },
  { label: "Subvencions concedides", valor: (f) => `${f.subvencions.n.toLocaleString("ca-ES")} · ${euro(f.subvencions.import, true)}`, num: (f) => f.subvencions.import },
  { label: "Convenis", valor: (f) => `${f.convenis.n} · ${euro(f.convenis.aportacio, true)}`, num: (f) => f.convenis.n },
  { label: "Retribució mitjana d'electes", valor: (f) => (f.retribucions.mitjana ? `${euro(f.retribucions.mitjana)} (${f.retribucions.any})` : "—"), num: (f) => f.retribucions.mitjana || null },
  { label: "Retribució màxima", valor: (f) => (f.retribucions.maxim ? `${euro(f.retribucions.maxim.import)} · ${f.retribucions.maxim.nom}` : "—"), num: (f) => f.retribucions.maxim?.import ?? null },
  { label: "Cost anual d'electes", valor: (f) => (f.retribucions.total ? euro(f.retribucions.total, true) : "—"), num: (f) => f.retribucions.total || null },
  { label: "Deute viu", valor: (f) => (f.deute ? `${euro(f.deute.deuteViu, true)} (${f.deute.any})` : "—"), num: (f) => f.deute?.deuteViu ?? null },
  { label: "Alertes (alta / mitjana)", valor: (f) => `${f.alertes.alta} / ${f.alertes.mitjana}`, num: (f) => f.alertes.alta },
  { label: "Actes (amb text / analitzades)", valor: (f) => `${f.actes.n} (${f.actes.ambText} / ${f.actes.analitzades})` },
];

export default function InstitucionsComparativaPage() {
  const { data: d, isLoading } = useComparativa("");
  const items = d?.items ?? [];
  return (
    <PaginaInstitucions ample titol="Comparativa" descripcio="Indicadors comparables de les institucions actives (el valor més alt de cada fila es destaca). Activa'n més a la Configuració.">
      {isLoading ? (
        <div className="space-y-12" aria-busy="true" aria-label="Carregant la comparativa">
          <Skeleton className="h-[160px] !rounded-card" />
          <Skeleton className="h-[420px] !rounded-card" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Columns3 size={18} />}
          title="No hi ha institucions actives per comparar"
          text="Activa'n almenys dues a Configuració per veure-les costat per costat."
          action={<Link href="/institucions/configuracio" className="inline-flex items-center h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold hover:bg-brand-hover">Ves a Configuració</Link>}
        />
      ) : (
        <>
          {items.length > 1 && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
              {[
                { t: "Pressupost per habitant", n: (f: FilaComparativa) => f.pressupost?.perHabitant ?? null, fmt: (v: number) => euro(v) },
                { t: "% contractes menors", n: (f: FilaComparativa) => f.contractes.pctMenors, fmt: (v: number) => `${Math.round(v)}%` },
                { t: "Concentració top 3 proveïdors", n: (f: FilaComparativa) => f.contractes.concentracioTop3, fmt: (v: number) => `${Math.round(v)}%` },
              ].map((g) => {
                const dades = items
                  .map((f) => ({ entitat: { key: f.id, nom: f.nom, color: f.colorPrimari, href: `/institucions/diputacions/${f.slug}/resum` }, valor: g.n(f) }))
                  .filter((x): x is { entitat: { key: string; nom: string; color: string | null; href: string }; valor: number } => x.valor !== null)
                  .sort((x, y) => y.valor - x.valor);
                return (
                  <SectionCard key={g.t} title={g.t}>
                    {dades.length ? <ComparisonBars label={g.t} data={dades} mitjana format={g.fmt} /> : <p className="text-[12px] text-text-secondary">Sense dades.</p>}
                  </SectionCard>
                );
              })}
            </div>
          )}
          <div className="relative rounded-card border border-border bg-surface shadow-card overflow-x-auto">
            <table className="w-full text-[12.5px] border-separate border-spacing-0">
              <thead>
                <tr>
                  <th scope="col" className="text-left px-14 py-10 text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary sticky left-0 z-[1] bg-background border-b border-border min-w-[180px]">Indicador</th>
                  {items.map((f) => (
                    <th key={f.id} scope="col" className="text-right px-12 py-10 min-w-[150px] bg-background border-b border-border">
                      <Link href={`/institucions/diputacions/${f.slug}/resum`} className="inline-flex items-center justify-end gap-6 text-[12px] font-semibold text-text-primary hover:text-brand">
                        <InstitucioLogo nom={f.nom} color={f.colorPrimari} size={20} className="!shadow-none" />
                        {f.nom}
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {INDICADORS.map((ind) => {
                  const nums = items.map((f) => ind.num?.(f) ?? null);
                  const max = Math.max(...nums.map((n) => n ?? -Infinity));
                  const totsIguals = nums.every((n) => n === nums[0]);
                  return (
                    <tr key={ind.label} className="group">
                      <th scope="row" className="text-left px-14 py-9 font-medium text-text-secondary sticky left-0 z-[1] bg-surface group-hover:bg-background border-b border-border" title={ind.ajuda}>{ind.label}</th>
                      {items.map((f, i) => {
                        const top = nums[i] !== null && nums[i] === max && items.length > 1 && !totsIguals;
                        return (
                          <td key={f.id} className={`px-12 py-9 text-right tabular-nums border-b border-border group-hover:bg-background/60 ${top ? "font-semibold text-text-primary bg-brand-light/40" : "text-text-secondary"}`}>
                            {ind.valor(f)}
                            {top && <span className="sr-only"> (valor més alt)</span>}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </PaginaInstitucions>
  );
}
