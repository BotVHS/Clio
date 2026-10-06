"use client";

/**
 * Capçalera del mòdul (espai parlamentari): molles, nom de l'espai,
 * legislatura, grup propi amb el seu color, rol de l'usuari i xifres ràpides
 * (escons del grup, diputats de la cambra i membres de l'equip).
 */

import Link from "next/link";
import { useMemo } from "react";
import { Landmark, Lock, ShieldCheck } from "lucide-react";
import { legislaturaRomana } from "@/lib/parlament-composicio";
import { useParlament } from "./ParlamentContext";
import { Breadcrumbs, GrupChip, StatusBadge } from "./ui";
import { calculaSectors } from "./composicio/tipus";
import { useComposicio, useEspaiResum } from "./useParlamentDades";

function legislaturaLabel(l: string | null): string | null {
  if (!l) return null;
  return /^\d+$/.test(l) ? legislaturaRomana(l) : l;
}

export function ParlamentHeader({ rolLabel, actiu }: { rolLabel: string; actiu: boolean }) {
  const { nom, legislatura, grupPropi, apiBase, basePath, can } = useParlament();
  const veuComposicio = can("composicio");
  const composicio = useComposicio(apiBase, veuComposicio);
  const resum = useEspaiResum(apiBase);

  const { propi, total } = useMemo(() => {
    if (!composicio.data) return { propi: null, total: null };
    const sectors = calculaSectors(composicio.data);
    return { propi: sectors.find((s) => s.propi) ?? null, total: sectors.reduce((a, s) => a + s.escons, 0) };
  }, [composicio.data]);
  const membres = resum.data ? Object.values(resum.data.resum.membres).reduce((a, b) => a + b, 0) : null;
  const leg = legislaturaLabel(legislatura);

  const stats: Array<{ label: string; value: number | null; href?: string; color?: string }> = [
    ...(veuComposicio && (composicio.isLoading || (total ?? 0) > 0)
      ? [
          { label: propi ? `Escons ${propi.label}` : "Escons del grup", value: composicio.isLoading ? null : propi?.escons ?? 0, href: `${basePath}/composicio`, color: propi?.color },
          { label: "Diputats", value: total, href: `${basePath}/composicio` },
        ]
      : []),
    { label: "Equip", value: membres, href: can("membres") ? `${basePath}/membres` : undefined },
  ];

  return (
    <header className="space-y-12">
      <Breadcrumbs items={[{ label: "Parlament", href: "/parlament" }, { label: nom }]} className="hidden sm:block" />
      <div className="flex flex-col lg:flex-row lg:items-center gap-14">
        <div className="flex items-start gap-12 min-w-0 flex-1">
          <span className="w-[44px] h-[44px] rounded-card bg-brand text-white flex items-center justify-center shrink-0 shadow-card" aria-hidden>
            <Landmark size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">Parlament de Catalunya</p>
            <h1 className="text-[20px] sm:text-[22px] font-bold tracking-[-0.3px] text-text-primary leading-tight mt-2 break-words">{nom}</h1>
            <div className="flex flex-wrap items-center gap-6 mt-8">
              {leg && <StatusBadge tone="brand">{leg} legislatura</StatusBadge>}
              {(propi || grupPropi) && (
                <GrupChip label={grupPropi || propi!.nom} color={propi?.color ?? "#94a3b8"} title="Grup parlamentari propi" propi />
              )}
              <StatusBadge icon={<ShieldCheck size={11} aria-hidden />} title="El teu rol en aquest espai">{rolLabel}</StatusBadge>
              {!actiu && <StatusBadge tone="warning" icon={<Lock size={10} aria-hidden />}>Desactivat</StatusBadge>}
            </div>
          </div>
        </div>

        <div role="list" aria-label="Xifres de l'espai" className="grid grid-flow-col auto-cols-fr lg:auto-cols-auto rounded-card border border-border bg-surface shadow-card divide-x divide-border shrink-0">
          {stats.map((s) => {
            const body = (
              <>
                <span className="flex text-[11px] text-text-secondary whitespace-nowrap items-center gap-5 truncate">
                  {s.color && <span className="w-[8px] h-[8px] rounded-full shrink-0" style={{ background: s.color }} aria-hidden />}
                  <span className="truncate">{s.label}</span>
                </span>
                <span className="block text-[18px] font-semibold text-text-primary tabular-nums leading-none mt-6">
                  {s.value === null ? <span className="inline-block h-[18px] w-[28px] rounded bg-slate-100 animate-pulse motion-reduce:animate-none align-middle" aria-label="Carregant" /> : s.value}
                </span>
              </>
            );
            return s.href ? (
              <Link key={s.label} role="listitem" href={s.href} className="block min-w-0 px-14 py-10 hover:bg-slate-50 first:rounded-l-card last:rounded-r-card transition-colors">
                {body}
              </Link>
            ) : (
              <div key={s.label} role="listitem" className="min-w-0 px-14 py-10">{body}</div>
            );
          })}
        </div>
      </div>
    </header>
  );
}
