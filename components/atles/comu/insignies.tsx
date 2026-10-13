"use client";

/**
 * Atles (client) — insígnies d'estat. Els colors dels estats venen del catàleg
 * (contracte: AtlesEstatRef.color) i es mostren com a punt + text (mai només color).
 */

import { AlertOctagon, AlertTriangle, Info, Lock, PenLine } from "lucide-react";
import type { AtlesComptador, AtlesEstatCandidaturaRef, AtlesEstatRef, AtlesOrganEstat, AtlesPrioritat, AtlesSeveritat } from "@/lib/atles-contracte";
import { comptador } from "./format";

const pill = "inline-flex items-center gap-6 rounded-pill border font-semibold whitespace-nowrap";
const mida = (petita?: boolean) => (petita ? "px-6 py-[1px] text-[11px]" : "px-8 py-[3px] text-[12px]");

/** Punt de color amb vora (es veu fins i tot amb el neutre). */
export function PuntColor({ color, className = "" }: { color: string; className?: string }) {
  return <span aria-hidden="true" className={`inline-block w-[9px] h-[9px] rounded-full border border-text-primary/20 shrink-0 ${className}`} style={{ backgroundColor: color }} />;
}

export function EstatImplantacioBadge({ estat, manual, petita }: { estat: Pick<AtlesEstatRef, "nom" | "color"> | null | undefined; manual?: boolean; petita?: boolean }) {
  if (!estat) return <span className={`${pill} ${mida(petita)} bg-background border-border text-text-tertiary`}>Sense dades</span>;
  return (
    <span className={`${pill} ${mida(petita)} bg-surface border-border text-text-primary`} title={manual ? "Estat fixat a mà" : undefined}>
      <PuntColor color={estat.color} />
      {estat.nom}
      {manual && (
        <>
          <PenLine size={11} className="text-text-tertiary" aria-hidden="true" />
          <span className="sr-only">(fixat a mà)</span>
        </>
      )}
    </span>
  );
}

export function EstatCandidaturaBadge({ estat, petita }: { estat: Pick<AtlesEstatCandidaturaRef, "nom" | "color"> | null | undefined; petita?: boolean }) {
  if (!estat) return <span className={`${pill} ${mida(petita)} bg-background border-border text-text-tertiary`}>Sense candidatura</span>;
  return (
    <span className={`${pill} ${mida(petita)} bg-surface border-border text-text-primary`}>
      <PuntColor color={estat.color} />
      {estat.nom}
    </span>
  );
}

const PRIORITAT: Record<AtlesPrioritat, { nom: string; cls: string }> = {
  ALTA: { nom: "Prioritat alta", cls: "bg-orange-50 border-orange-200 text-orange-800" },
  MITJANA: { nom: "Prioritat mitjana", cls: "bg-amber-50 border-amber-200 text-amber-800" },
  BAIXA: { nom: "Prioritat baixa", cls: "bg-background border-border text-text-secondary" },
};
/** Codificació numèrica de la tupla del mapa (AtlesMapaFila[3]) */
export const PRIORITAT_DE_NUM: Record<number, AtlesPrioritat | null> = { 0: null, 1: "ALTA", 2: "MITJANA", 3: "BAIXA" };
export const NOM_PRIORITAT: Record<AtlesPrioritat, string> = { ALTA: "Alta", MITJANA: "Mitjana", BAIXA: "Baixa" };

export function PrioritatBadge({ prioritat, petita }: { prioritat: AtlesPrioritat | null | undefined; petita?: boolean }) {
  if (!prioritat) return null;
  const p = PRIORITAT[prioritat];
  return <span className={`${pill} ${mida(petita)} ${p.cls}`}>{p.nom}</span>;
}

const SEVERITAT: Record<AtlesSeveritat, { nom: string; cls: string; Icona: typeof Info }> = {
  CRITICA: { nom: "Crítica", cls: "bg-red-50 border-red-200 text-red-800", Icona: AlertOctagon },
  AVIS: { nom: "Avís", cls: "bg-amber-50 border-amber-200 text-amber-800", Icona: AlertTriangle },
  INFO: { nom: "Info", cls: "bg-sky-50 border-sky-200 text-sky-800", Icona: Info },
};

export function SeveritatBadge({ severitat, petita, children }: { severitat: AtlesSeveritat; petita?: boolean; children?: React.ReactNode }) {
  const s = SEVERITAT[severitat];
  return (
    <span className={`${pill} ${mida(petita)} ${s.cls}`}>
      <s.Icona size={petita ? 11 : 12} aria-hidden="true" />
      {children ?? s.nom}
    </span>
  );
}

/** Salut d'un òrgan (AtlesOrganResum.salut / AtlesMapaFila[8]). */
export const SALUT_ORGAN: Record<number, { nom: string; cls: string }> = {
  0: { nom: "Sense comitè", cls: "bg-background border-border text-text-tertiary" },
  1: { nom: "Provisional", cls: "bg-sky-50 border-sky-200 text-sky-800" },
  2: { nom: "Amb vacants", cls: "bg-amber-50 border-amber-200 text-amber-800" },
  3: { nom: "Complet", cls: "bg-emerald-50 border-emerald-200 text-emerald-800" },
  4: { nom: "Mandat caducat", cls: "bg-red-50 border-red-200 text-red-800" },
};

export function SalutOrganBadge({ salut, petita }: { salut: number; petita?: boolean }) {
  const s = SALUT_ORGAN[salut] ?? SALUT_ORGAN[0];
  return <span className={`${pill} ${mida(petita)} ${s.cls}`}>{s.nom}</span>;
}

const ESTAT_ORGAN: Record<AtlesOrganEstat, string> = { PROVISIONAL: "Provisional", CONSTITUIT: "Constituït", EN_RENOVACIO: "En renovació", DISSOLT: "Dissolt" };
export function EstatOrganBadge({ estat, petita }: { estat: AtlesOrganEstat; petita?: boolean }) {
  const cls =
    estat === "CONSTITUIT" ? "bg-emerald-50 border-emerald-200 text-emerald-800" : estat === "DISSOLT" ? "bg-background border-border text-text-tertiary" : "bg-sky-50 border-sky-200 text-sky-800";
  return <span className={`${pill} ${mida(petita)} ${cls}`}>{ESTAT_ORGAN[estat]}</span>;
}

/** Comptador que pot venir emmascarat ("<3") o sense permís. */
export function Comptador({ valor, className = "" }: { valor: AtlesComptador | null | undefined; className?: string }) {
  if (valor === null || valor === undefined)
    return (
      <span className={`inline-flex items-center gap-4 text-text-tertiary ${className}`} title="Cal permís per veure-ho">
        <Lock size={11} aria-hidden="true" />
        <span className="sr-only">Sense permís</span>—
      </span>
    );
  const emmascarat = typeof valor === "string";
  return (
    <span className={className} title={emmascarat ? "Valor petit emmascarat per privacitat" : undefined}>
      {comptador(valor)}
    </span>
  );
}
