"use client";

/**
 * Peces visuals de la Base de Coneixement (i del preparador de mocions):
 * xips de resultat i origen, barra de votació per grups, marca de grup,
 * etiquetes, avís d'error amb reintent i descàrrega de fitxers amb control d'errors.
 */

import { AlertCircle, RotateCcw } from "lucide-react";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { Xip } from "@/components/municipi/preparacio/ui";
import { errorText } from "@/components/municipi/preparacio/usePreparacio";
import type { ColorUI } from "@/lib/municipi-preparacio";
import {
  COMPLIMENT_MOCIO_LABEL,
  ORIGEN_MOCIO_LABEL,
  RESULTAT_MOCIO_LABEL,
  SENTIT_VOT_LABEL,
  type ComplimentMocio,
  type OrigenMocio,
  type ResultatMocio,
  type SentitVot,
  type VotGrup,
} from "@/lib/municipi-coneixement-api";

/** Grup municipal mínim per als selectors i les marques de color */
export interface GrupOpcio {
  id: string;
  nom: string;
  sigles: string | null;
  color: string;
  govern?: boolean;
  propi?: boolean;
  actiu?: boolean;
}

export function nomGrup(g: Pick<GrupOpcio, "nom" | "sigles">): string {
  return g.sigles || g.nom;
}

// ─── Resultat, origen, compliment ────────────────────────────────────────────

export const COLOR_RESULTAT: Record<ResultatMocio, ColorUI> = {
  PENDENT: "sky",
  APROVADA: "emerald",
  APROVADA_ESMENADA: "emerald",
  REBUTJADA: "rose",
  RETIRADA: "slate",
  SOBRE_LA_TAULA: "amber",
  URGENCIA_NO_ADMESA: "orange",
  NO_DEBATUDA: "slate",
  DESCONEGUT: "slate",
};

/** Etiquetes curtes per a xips (les llargues, al title) */
const RESULTAT_CURT: Partial<Record<ResultatMocio, string>> = {
  PENDENT: "Pendent",
  SOBRE_LA_TAULA: "Sobre la taula",
  NO_DEBATUDA: "No debatuda",
  DESCONEGUT: "Desconegut",
  APROVADA_ESMENADA: "Aprovada amb esmenes",
};

export function ResultatXip({ resultat, size = "sm" }: { resultat: ResultatMocio; size?: "xs" | "sm" | "md" }) {
  return (
    <Xip color={COLOR_RESULTAT[resultat]} size={size} title={RESULTAT_MOCIO_LABEL[resultat]}>
      {RESULTAT_CURT[resultat] ?? RESULTAT_MOCIO_LABEL[resultat]}
    </Xip>
  );
}

const ORIGEN_CURT: Record<OrigenMocio, string> = {
  PROPIA: "Nostra",
  ALTRE_GRUP: "Altre grup",
  ALTRE_MUNICIPI: "Altre municipi",
  PLANTILLA_PARTIT: "Plantilla del partit",
  ENTITAT: "Entitat",
};
const COLOR_ORIGEN: Record<OrigenMocio, ColorUI> = {
  PROPIA: "indigo",
  ALTRE_GRUP: "slate",
  ALTRE_MUNICIPI: "violet",
  PLANTILLA_PARTIT: "sky",
  ENTITAT: "orange",
};

export function OrigenXip({ origen, municipi }: { origen: OrigenMocio; municipi?: string | null }) {
  return (
    <Xip color={COLOR_ORIGEN[origen]} size="xs" title={ORIGEN_MOCIO_LABEL[origen]}>
      {origen === "ALTRE_MUNICIPI" && municipi ? municipi : ORIGEN_CURT[origen]}
    </Xip>
  );
}

const COLOR_COMPLIMENT: Record<ComplimentMocio, ColorUI> = {
  NO_APLICA: "slate",
  PENDENT: "amber",
  EN_CURS: "sky",
  COMPLERTA: "emerald",
  PARCIAL: "amber",
  INCOMPLERTA: "rose",
};

export function ComplimentXip({ compliment }: { compliment: ComplimentMocio }) {
  if (compliment === "NO_APLICA") return null;
  return (
    <Xip color={COLOR_COMPLIMENT[compliment]} size="xs">
      Compliment: {COMPLIMENT_MOCIO_LABEL[compliment].toLowerCase()}
    </Xip>
  );
}

// ─── Votació ─────────────────────────────────────────────────────────────────

export const SENTIT_CLS: Record<SentitVot, { barra: string; text: string; chip: string }> = {
  FAVOR: { barra: "bg-emerald-500", text: "text-emerald-700", chip: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  CONTRA: { barra: "bg-rose-500", text: "text-rose-700", chip: "bg-rose-50 text-rose-700 border-rose-200" },
  ABSTENCIO: { barra: "bg-amber-400", text: "text-amber-800", chip: "bg-amber-50 text-amber-800 border-amber-200" },
  ABSENT: { barra: "bg-slate-300", text: "text-slate-600", chip: "bg-slate-50 text-slate-600 border-slate-200" },
};

function resumVotacio(v: VotGrup[]): string {
  return v.map((x) => `${x.grup}: ${SENTIT_VOT_LABEL[x.sentit].toLowerCase()}${x.vots != null ? ` (${x.vots})` : ""}`).join("; ");
}

/**
 * Mini barra de votació: un segment per grup, amb el color del sentit del vot
 * i amplada proporcional als vots (o igual si no se'n saben). Text accessible.
 */
export function BarraVotacio({ votacio, grups, className = "" }: { votacio: VotGrup[]; grups?: GrupOpcio[]; className?: string }) {
  if (!votacio.length) return null;
  const total = votacio.reduce((s, v) => s + (v.vots ?? 1), 0) || 1;
  const perGrup = new Map((grups ?? []).map((g) => [g.id, g]));
  return (
    <span className={`inline-flex flex-col gap-3 min-w-0 ${className}`}>
      <span role="img" aria-label={`Votació: ${resumVotacio(votacio)}`} className="flex h-[6px] w-full rounded-full overflow-hidden bg-slate-100 gap-[1px]">
        {votacio.map((v, i) => (
          <span
            key={`${v.grup}-${i}`}
            className={`h-full ${SENTIT_CLS[v.sentit].barra}`}
            style={{ width: `${((v.vots ?? 1) / total) * 100}%` }}
            title={`${v.grup}: ${SENTIT_VOT_LABEL[v.sentit]}${v.vots != null ? ` (${v.vots})` : ""}`}
          />
        ))}
      </span>
      <span className="flex flex-wrap gap-x-8 gap-y-1" aria-hidden>
        {votacio.map((v, i) => {
          const g = v.grupId ? perGrup.get(v.grupId) : undefined;
          return (
            <span key={`${v.grup}-${i}`} className="inline-flex items-center gap-3 text-[10px] text-text-secondary whitespace-nowrap">
              <span className="w-[7px] h-[7px] rounded-[2px]" style={{ backgroundColor: g?.color ?? "#94a3b8" }} />
              {g ? nomGrup(g) : v.grup}
              <span className={`font-semibold ${SENTIT_CLS[v.sentit].text}`}>{v.sentit === "FAVOR" ? "sí" : v.sentit === "CONTRA" ? "no" : v.sentit === "ABSTENCIO" ? "abst." : "abs."}</span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

/** Taula de votació completa (detall) */
export function TaulaVotacio({ votacio, grups }: { votacio: VotGrup[]; grups?: GrupOpcio[] }) {
  if (!votacio.length) return <p className="text-[12px] text-text-tertiary">Sense dades de votació.</p>;
  const perGrup = new Map((grups ?? []).map((g) => [g.id, g]));
  const totals = votacio.reduce<Record<SentitVot, number>>(
    (acc, v) => ({ ...acc, [v.sentit]: acc[v.sentit] + (v.vots ?? 0) }),
    { FAVOR: 0, CONTRA: 0, ABSTENCIO: 0, ABSENT: 0 }
  );
  const ambVots = votacio.some((v) => v.vots != null);
  return (
    <div className="space-y-8">
      <BarraVotacio votacio={votacio} grups={grups} className="w-full" />
      <ul className="divide-y divide-border">
        {votacio.map((v, i) => {
          const g = v.grupId ? perGrup.get(v.grupId) : undefined;
          return (
            <li key={`${v.grup}-${i}`} className="flex items-center gap-8 py-6 text-[12px]">
              <span className="w-[9px] h-[9px] rounded-[2px] shrink-0" style={{ backgroundColor: g?.color ?? "#94a3b8" }} aria-hidden />
              <span className="flex-1 min-w-0 truncate font-medium text-text-primary" title={g?.nom ?? v.grup}>
                {g ? nomGrup(g) : v.grup}
              </span>
              {v.vots != null && <span className="text-text-tertiary tabular-nums">{v.vots} vots</span>}
              <span className={`inline-flex px-6 py-[1px] rounded-pill border text-[10px] font-semibold ${SENTIT_CLS[v.sentit].chip}`}>{SENTIT_VOT_LABEL[v.sentit]}</span>
            </li>
          );
        })}
      </ul>
      {ambVots && (
        <p className="text-[11px] text-text-secondary tabular-nums">
          {totals.FAVOR} a favor · {totals.CONTRA} en contra · {totals.ABSTENCIO} abstencions
        </p>
      )}
    </div>
  );
}

// ─── Altres ──────────────────────────────────────────────────────────────────

export function Etiquetes({ items, max = 6, onClick }: { items: string[]; max?: number; onClick?: (e: string) => void }) {
  if (!items.length) return null;
  const visibles = items.slice(0, max);
  return (
    <span className="inline-flex flex-wrap gap-4">
      {visibles.map((e) =>
        onClick ? (
          <button
            key={e}
            type="button"
            onClick={() => onClick(e)}
            className="inline-flex items-center min-h-[22px] px-6 rounded-pill bg-background border border-border text-[10px] font-medium text-text-secondary hover:text-brand hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            title={`Filtra per «${e}»`}
          >
            #{e}
          </button>
        ) : (
          <span key={e} className="inline-flex items-center px-6 py-[1px] rounded-pill bg-background border border-border text-[10px] font-medium text-text-secondary">
            #{e}
          </span>
        )
      )}
      {items.length > max && <span className="text-[10px] text-text-tertiary self-center">+{items.length - max}</span>}
    </span>
  );
}

export function ErrorCarrega({ text, error, onRetry }: { text: string; error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-14 flex flex-wrap items-center gap-12">
      <AlertCircle size={15} className="text-red-700 shrink-0" aria-hidden />
      <p className="flex-1 min-w-[200px] text-[13px] text-red-800">
        {text}: {errorText(error)}
      </p>
      <ActionButton variant="secondary" onClick={onRetry}>
        <RotateCcw size={13} aria-hidden /> Torna-ho a provar
      </ActionButton>
    </div>
  );
}

export function SensePermis({ text }: { text: string }) {
  return <p className="text-[13px] text-text-secondary">{text}</p>;
}

/** Descarrega un fitxer de l'API mostrant l'error del servidor si falla. */
export async function descarregaFitxer(url: string, nomDefecte: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) {
    const d = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(d.error || (res.status === 404 ? "No s'ha trobat el fitxer" : `Error ${res.status}`));
  }
  const blob = await res.blob();
  const cd = res.headers.get("content-disposition") ?? "";
  const nom = /filename\*=UTF-8''([^;]+)/.exec(cd)?.[1] ?? /filename="?([^";]+)"?/.exec(cd)?.[1];
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = nom ? decodeURIComponent(nom) : nomDefecte;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** «1.234 caràcters» / «12 pàg.» */
export function metaText(caracters: number, pagines?: number | null): string {
  const out: string[] = [];
  if (pagines) out.push(`${pagines} ${pagines === 1 ? "pàgina" : "pàgines"}`);
  if (caracters) out.push(`${caracters.toLocaleString("ca-ES")} caràcters`);
  return out.join(" · ");
}

/** Enllaç segur (només http/https) */
export function urlSegura(u: string | null | undefined): string | null {
  return u && /^https?:\/\//i.test(u.trim()) ? u.trim() : null;
}
