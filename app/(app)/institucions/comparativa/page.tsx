"use client";

import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import { useComparativa, type FilaComparativa } from "@/lib/institucions-hooks";
import { euro } from "@/components/institucions/format";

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
        <Card>Carregant…</Card>
      ) : (
        <Card className="!p-0 overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left p-10 font-semibold text-text-tertiary sticky left-0 bg-surface">Indicador</th>
                {items.map((f) => (
                  <th key={f.id} className="text-right p-10 font-semibold min-w-[150px]">
                    <Link href={`/institucions/diputacions/${f.slug}/resum`} className="hover:underline" style={{ color: f.colorPrimari ?? undefined }}>{f.nom}</Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {INDICADORS.map((ind) => {
                const nums = items.map((f) => ind.num?.(f) ?? null);
                const max = Math.max(...nums.map((n) => n ?? -Infinity));
                return (
                  <tr key={ind.label} className="border-b border-border last:border-0">
                    <td className="p-10 text-text-secondary sticky left-0 bg-surface" title={ind.ajuda}>{ind.label}</td>
                    {items.map((f, i) => (
                      <td key={f.id} className={`p-10 text-right tabular-nums ${nums[i] !== null && nums[i] === max && items.length > 1 ? "font-bold text-text-primary" : "text-text-secondary"}`}>{ind.valor(f)}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </PaginaInstitucions>
  );
}
