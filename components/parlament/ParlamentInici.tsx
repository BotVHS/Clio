"use client";

/**
 * Inici d'un espai parlamentari (tauler de control): indicadors clau (escons
 * del grup, cambra, equip i feina oberta), resum de la composició amb
 * l'hemicicle, l'estat del tauler, l'agenda i les sincronitzacions (encara
 * properament) i les funcionalitats que vindran.
 */

import Link from "next/link";
import { useMemo } from "react";
import {
  ArrowRight, Armchair, CalendarDays, ClipboardList, Database, FileText, Gavel, KanbanSquare, Landmark, RefreshCw, Route,
  Search, Upload, Users, UsersRound, type LucideIcon,
} from "lucide-react";
import { PARLAMENT_CARRECS, PARLAMENT_CARREC_LABELS, PARLAMENT_FEATURE_MAP } from "@/lib/parlament-espai-permissions";
import { legislaturaRomana } from "@/lib/parlament-composicio";
import { useParlament } from "./ParlamentContext";
import { formatDia } from "./tauler/ui";
import { calculaSectors } from "./composicio/tipus";
import { Hemicicle, LlegendaEscons } from "./composicio/Hemicicle";
import { useComposicio, useEspaiResum } from "./useParlamentDades";
import {
  ErrorState, ProperamentBadge, SectionCard, SectionLabel, StatGrid, StatTile, StatusBadge, StatusDot, type Tone,
} from "./ui";

const PROPERAMENT: Array<{ key: string; icon: LucideIcon }> = [
  { key: "plens", icon: Landmark },
  { key: "comissions", icon: UsersRound },
  { key: "iniciatives", icon: FileText },
  { key: "tramitacio", icon: Route },
  { key: "govern", icon: Gavel },
  { key: "preparacio", icon: ClipboardList },
  { key: "cerca", icon: Search },
];

const LINK_CLS = "inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:text-brand-hover rounded-[4px] hover:underline underline-offset-2";

export function ParlamentInici() {
  const { apiBase, basePath, can } = useParlament();
  const veuComposicio = can("composicio");
  const veuTauler = can("tauler");
  const resum = useEspaiResum(apiBase);
  const composicio = useComposicio(apiBase, veuComposicio);
  const data = resum.data;

  const sectors = useMemo(() => (composicio.data ? calculaSectors(composicio.data) : []), [composicio.data]);
  const total = sectors.reduce((a, s) => a + s.escons, 0);
  const majoria = Math.floor(total / 2) + 1;
  const propi = sectors.find((s) => s.propi) ?? null;
  const teComposicio = total > 0;

  const totalMembres = data ? Object.values(data.resum.membres).reduce((a, b) => a + b, 0) : null;
  const properament = PROPERAMENT.filter((p) => can(p.key));
  const loadingComp = veuComposicio && composicio.isLoading;

  return (
    <div className="max-w-[1200px] space-y-24">
      {resum.isError && (
        <ErrorState title="No s'ha pogut carregar el resum de l'espai" message={(resum.error as Error)?.message} onRetry={() => resum.refetch()} />
      )}

      {/* Indicadors */}
      <StatGrid>
        {veuComposicio && (
          <StatTile
            label={propi ? `Escons · ${propi.label}` : "Escons del grup"}
            value={loadingComp ? null : propi ? propi.escons : "—"}
            unit={propi ? `de ${total}` : undefined}
            accent={propi?.color}
            icon={<Armchair size={14} />}
            href={`${basePath}/composicio`}
            detail={propi ? `${((propi.escons / Math.max(1, total)) * 100).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} % de la cambra` : teComposicio ? "Marca el grup propi a Composició" : "Sense composició importada"}
          />
        )}
        {veuComposicio && (
          <StatTile
            label="Cambra"
            value={loadingComp ? null : teComposicio ? total : "—"}
            unit={teComposicio ? "diputats" : undefined}
            icon={<Landmark size={14} />}
            href={`${basePath}/composicio`}
            detail={teComposicio ? `${sectors.filter((s) => s.key !== "__sense").length} grups · majoria ${majoria}` : "Importa-la des de Composició"}
          />
        )}
        <StatTile
          label="Equip de l'espai"
          value={resum.isError ? "—" : totalMembres}
          unit={totalMembres !== null ? (totalMembres === 1 ? "membre" : "membres") : undefined}
          icon={<Users size={14} />}
          href={can("membres") ? `${basePath}/membres` : undefined}
          detail={
            data
              ? PARLAMENT_CARRECS.filter((c) => data.resum.membres[c]).map((c) => `${data.resum.membres[c]} ${PARLAMENT_CARREC_LABELS[c].toLowerCase()}`).join(" · ") || "—"
              : undefined
          }
        />
        {veuTauler && (
          <StatTile
            label="Targetes obertes"
            value={resum.isError ? "—" : data?.resum.tasquesObertes ?? (data ? 0 : null)}
            icon={<KanbanSquare size={14} />}
            href={`${basePath}/tauler`}
            detail={data?.resum.sprintActiu ? `Sprint: ${data.resum.sprintActiu.nom}` : "Al tauler i al backlog"}
          />
        )}
      </StatGrid>

      <div className="grid grid-cols-1 gap-16 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-start">
        {/* Columna principal */}
        <div className="space-y-16 min-w-0">
          {veuComposicio && (
            <SectionCard
              title="Composició del Parlament"
              icon={<Armchair size={15} />}
              description={composicio.data?.legislatura ? `${legislaturaRomana(composicio.data.legislatura)} legislatura` : undefined}
              actions={teComposicio ? <Link href={`${basePath}/composicio`} className={LINK_CLS}>Veure-la sencera <ArrowRight size={13} aria-hidden /></Link> : undefined}
            >
              {composicio.isError ? (
                <ErrorState compact title="No s'ha pogut carregar la composició" onRetry={() => composicio.refetch()} />
              ) : loadingComp ? (
                <div className="h-[200px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Carregant la composició" />
              ) : !teComposicio ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-12 py-8">
                  <span className="w-[40px] h-[40px] rounded-card bg-background border border-border flex items-center justify-center text-text-tertiary shrink-0" aria-hidden>
                    <Armchair size={18} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-text-primary">Encara no hi ha cap composició importada</p>
                    <p className="text-[12px] text-text-secondary mt-2">Importa els grups i els diputats (JSON o CSV) per veure l&apos;hemicicle i les fitxes.</p>
                  </div>
                  {can("composicio", "EDIT") && (
                    <Link href={`${basePath}/composicio`} className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-brand text-white text-[13px] font-semibold hover:bg-brand-hover transition-colors shrink-0">
                      <Upload size={14} aria-hidden /> Importar
                    </Link>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-16 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-center">
                  <Hemicicle sectors={sectors} total={total} compact />
                  <LlegendaEscons sectors={sectors.slice(0, 8)} total={total} />
                </div>
              )}
            </SectionCard>
          )}

          {veuTauler && (
            <SectionCard
              title="Tauler de l'equip"
              icon={<KanbanSquare size={15} />}
              actions={<Link href={`${basePath}/tauler`} className={LINK_CLS}>Obrir el tauler <ArrowRight size={13} aria-hidden /></Link>}
            >
              {!data ? (
                <div className="h-[52px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none" aria-hidden />
              ) : data.resum.sprintActiu ? (
                <div className="flex flex-wrap items-center gap-x-16 gap-y-8">
                  <StatusBadge tone="progress" dot>Sprint actiu</StatusBadge>
                  <p className="text-[14px] font-semibold text-text-primary">{data.resum.sprintActiu.nom}</p>
                  {data.resum.sprintActiu.dataFi && (
                    <p className="text-[12px] text-text-secondary">Fins al {formatDia(data.resum.sprintActiu.dataFi, { day: "numeric", month: "long" })}</p>
                  )}
                  <p className="ml-auto text-[12px] text-text-secondary tabular-nums">{data.resum.tasquesObertes ?? 0} targetes obertes</p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-12 gap-y-6">
                  <StatusBadge>Sense sprint actiu</StatusBadge>
                  <p className="text-[13px] text-text-secondary">
                    {data.resum.tasquesObertes ?? 0} targetes obertes al tauler i al backlog. Planifica un sprint per prioritzar la feina de les properes setmanes.
                  </p>
                </div>
              )}
            </SectionCard>
          )}
        </div>

        {/* Columna lateral */}
        <div className="space-y-16 min-w-0">
          <SectionCard title="Agenda parlamentària" icon={<CalendarDays size={15} />} actions={<ProperamentBadge />}>
            <ul className="space-y-10" aria-label="Exemple de l'agenda (properament)">
              {[
                { dia: "Dimarts", titol: "Sessió plenària", meta: "Ordre del dia i intervencions del grup" },
                { dia: "Dijous", titol: "Comissions", meta: "Compareixences i sessions informatives" },
              ].map((e) => (
                <li key={e.titol} className="flex items-start gap-12">
                  <span className="w-[44px] shrink-0 rounded-small border border-dashed border-slate-300 py-4 text-center text-[10px] font-semibold uppercase tracking-[0.5px] text-text-tertiary">
                    {e.dia.slice(0, 3)}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-text-secondary">{e.titol}</span>
                    <span className="block text-[12px] text-text-tertiary">{e.meta}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-[12px] text-text-secondary mt-12 pt-12 border-t border-border">
              Els plens i les comissions de la setmana, amb la preparació del grup, apareixeran aquí.
            </p>
          </SectionCard>

          <SectionCard title="Sincronitzacions" icon={<RefreshCw size={15} />} description="Fonts de dades de l'espai i el seu estat.">
            <ul className="divide-y divide-border -my-4">
              <FontDades
                icon={Database}
                nom="Composició"
                estat={
                  !veuComposicio ? { tone: "neutral", text: "Sense accés" } :
                  loadingComp ? { tone: "progress", text: "Comprovant…" } :
                  teComposicio ? { tone: "success", text: `${total} diputats` } : { tone: "warning", text: "Pendent d'importar" }
                }
                detall="Importació manual (JSON o CSV)"
              />
              <FontDades icon={Landmark} nom="Sessions i plens" estat={null} detall="parlament.cat" />
              <FontDades icon={FileText} nom="Iniciatives i tramitació" estat={null} detall="parlament.cat" />
            </ul>
          </SectionCard>
        </div>
      </div>

      {properament.length > 0 && (
        <section className="space-y-10" aria-labelledby="properament-titol">
          <SectionLabel>
            <span id="properament-titol">Properament en aquest espai</span>
          </SectionLabel>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
            {properament.map(({ key, icon: Icon }) => {
              const f = PARLAMENT_FEATURE_MAP[key];
              return (
                <li key={key} className="flex gap-10 px-14 py-12 rounded-card border border-dashed border-slate-300 bg-surface/60">
                  <Icon size={15} className="text-text-tertiary shrink-0 mt-[2px]" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-text-primary">{f?.label ?? key}</p>
                    <p className="text-[12px] text-text-secondary leading-relaxed mt-2 line-clamp-2">{f?.description}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function FontDades({
  icon: Icon, nom, estat, detall,
}: {
  icon: LucideIcon;
  nom: string;
  /** null = funcionalitat encara no disponible */
  estat: { tone: Tone; text: string } | null;
  detall: string;
}) {
  return (
    <li className="flex items-center gap-10 py-10">
      <span className="w-[30px] h-[30px] rounded-small bg-background border border-border flex items-center justify-center text-text-tertiary shrink-0" aria-hidden>
        <Icon size={14} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium text-text-primary">{nom}</span>
        <span className="block text-[11px] text-text-tertiary truncate">{detall}</span>
      </span>
      {estat ? (
        <span className="inline-flex items-center gap-6 text-[12px] text-text-secondary whitespace-nowrap">
          <StatusDot tone={estat.tone} /> {estat.text}
        </span>
      ) : (
        <ProperamentBadge />
      )}
    </li>
  );
}
