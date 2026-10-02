"use client";

/**
 * Targeta d'un resultat de la Cerca Global (transcripció, ple, decret, moment
 * d'anàlisi o compromís). La targeta sencera és un enllaç: els fragments de
 * transcripció obren el ple al segon exacte.
 */

import { forwardRef } from "react";
import Link from "next/link";
import { Gavel, Handshake, Mic, Play, ScrollText, Sparkles } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { Skeleton } from "@/components/ui/Skeleton";
import { extracte, type CercaHit, type CercaHitTipus } from "@/lib/municipi-plens-cerca";
import { formatTemps, periodeEfectiu } from "@/lib/municipi-plens";
import type { GrupMunicipal } from "@/lib/municipi-grups";
import { AvatarParlant, formatDataPle, titolPeriode } from "../ui";
import { AvatarRegidor, COLOR_SENSE_GRUP, GrupChip } from "../regidors-ui";
import type { GrupsIndex } from "../useGrups";
import { tramsCoincidents } from "./model";

export const TIPUS_META: Record<CercaHitTipus, { label: string; icon: typeof Mic; cls: string }> = {
  transcripcio: { label: "Transcripció", icon: Mic, cls: "bg-sky-50 text-sky-800 border-sky-200" },
  ple: { label: "Ple", icon: Gavel, cls: "bg-brand-light text-brand border-brand/25" },
  decret: { label: "Decret", icon: ScrollText, cls: "bg-violet-50 text-violet-800 border-violet-200" },
  analisi: { label: "Anàlisi IA", icon: Sparkles, cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  compromis: { label: "Compromís", icon: Handshake, cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

export function TipusBadge({ tipus, className = "" }: { tipus: CercaHitTipus; className?: string }) {
  const meta = TIPUS_META[tipus] ?? TIPUS_META.ple;
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-4 text-[10px] font-semibold px-7 py-[2px] rounded-pill border whitespace-nowrap ${meta.cls} ${className}`}>
      <Icon size={10} aria-hidden />
      {meta.label}
    </span>
  );
}

/** Text amb els termes de la consulta marcats (sense tenir en compte accents ni majúscules). */
export function Ressaltat({ text, termes }: { text: string; termes: string[] }) {
  const trams = tramsCoincidents(text, termes);
  if (trams.length === 0) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let pos = 0;
  trams.forEach(([a, b], i) => {
    if (a > pos) out.push(text.slice(pos, a));
    out.push(
      <mark key={i} className="bg-amber-100 text-text-primary rounded-[3px] px-[1px] font-medium">
        {text.slice(a, b)}
      </mark>
    );
    pos = b;
  });
  if (pos < text.length) out.push(text.slice(pos));
  return <>{out}</>;
}

/** Context del ple d'un resultat: "Ple d'agost de 2026". */
export function contextPle(hit: Pick<CercaHit, "periodeAny" | "periodeMes" | "dataPle">): string | null {
  const p = periodeEfectiu({ periodeAny: hit.periodeAny, periodeMes: hit.periodeMes, dataPle: hit.dataPle });
  return p ? titolPeriode(p) : null;
}

/** Grup del parlant: el de l'índex (amb sigles) si existeix; si no, el que porta el resultat. */
function grupDelHit(hit: CercaHit, index: GrupsIndex | null): GrupMunicipal | null {
  const r = hit.regidor;
  if (!r?.grupId) return null;
  const g = index?.grupPerId.get(r.grupId);
  if (g) return { ...g, color: r.color || g.color };
  return {
    id: r.grupId,
    nom: r.grupNom || "Grup",
    sigles: null,
    color: r.color || COLOR_SENSE_GRUP,
    govern: false,
    descripcio: null,
    web: null,
    ordre: 0,
    actiu: true,
  };
}

interface HitCardProps {
  hit: CercaHit;
  termes: string[];
  grups: GrupsIndex | null;
  /** Número de cita (Cerca IA) */
  numero?: number;
  /** Destacat temporalment (en clicar una cita) */
  destacat?: boolean;
  /** Dins d'un grup per ple: s'amaga el context del ple (ja és a la capçalera) */
  dinsPle?: boolean;
}

export const HitCard = forwardRef<HTMLAnchorElement, HitCardProps>(function HitCard({ hit, termes, grups, numero, destacat, dinsPle }, ref) {
  const { basePath } = useMunicipi();
  const href = `${basePath}${hit.ruta}`;
  const text = extracte(hit.text || "", termes, 300);
  const ple = contextPle(hit);
  const esParaula = hit.tipus === "transcripcio" || (hit.inici != null && !!(hit.regidor || hit.parlant));
  const regidorFoto = hit.regidor ? grups?.regidorPerId.get(hit.regidor.id)?.foto ?? null : null;
  const grup = grupDelHit(hit, grups);
  const nomParlant = hit.regidor?.nom || hit.parlant || "Parlant sense identificar";
  const Icon = (TIPUS_META[hit.tipus] ?? TIPUS_META.ple).icon;
  const data = hit.tipus === "decret" ? formatDataPle(hit.dataPle, { day: "numeric", month: "short", year: "numeric" }) : "";

  return (
    <Link
      ref={ref}
      href={href}
      className={`group relative flex gap-12 p-12 sm:p-14 rounded-card border bg-surface transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        destacat ? "border-brand/50 ring-2 ring-brand/25 shadow-card-hover" : "border-border shadow-card hover:border-slate-300 hover:shadow-card-hover"
      }`}
    >
      {numero != null && (
        <span
          className={`absolute -left-[9px] top-12 w-[22px] h-[22px] rounded-full border text-[11px] font-bold tabular-nums flex items-center justify-center transition-colors ${
            destacat ? "bg-brand border-brand text-white" : "bg-surface border-border text-text-secondary group-hover:border-brand/40 group-hover:text-brand"
          }`}
          aria-hidden
        >
          {numero}
        </span>
      )}
      {numero != null && <span className="sr-only">Font {numero}: </span>}

      <span className="shrink-0 pt-[1px]">
        {esParaula ? (
          hit.regidor ? (
            <AvatarRegidor regidor={{ nom: hit.regidor.nom, foto: regidorFoto }} grup={grup} size={32} />
          ) : (
            <AvatarParlant speaker={hit.parlant} nom={nomParlant} size={32} />
          )
        ) : (
          <span className="w-[32px] h-[32px] rounded-small bg-background border border-border flex items-center justify-center text-text-tertiary" aria-hidden>
            <Icon size={15} />
          </span>
        )}
      </span>

      <span className="flex-1 min-w-0 block">
        <span className="flex items-start gap-8">
          <span className="flex-1 min-w-0 block">
            {esParaula ? (
              <span className="flex flex-wrap items-center gap-x-8 gap-y-2">
                <span className="text-[13px] font-semibold text-text-primary group-hover:text-brand transition-colors">{nomParlant}</span>
                {hit.regidor && <GrupChip grup={grup} />}
              </span>
            ) : (
              <span className="block text-[14px] font-semibold leading-snug text-text-primary group-hover:text-brand transition-colors break-words">
                {hit.tipus === "ple" && ple ? ple : hit.titol}
              </span>
            )}
          </span>
          <TipusBadge tipus={hit.tipus} className="shrink-0 mt-[1px]" />
        </span>

        {text && (
          <span className={`block mt-4 text-[13px] leading-relaxed text-text-secondary break-words ${esParaula ? "line-clamp-4" : "line-clamp-3"}`}>
            {esParaula ? <>«<Ressaltat text={text} termes={termes} />»</> : <Ressaltat text={text} termes={termes} />}
          </span>
        )}

        <span className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-4 text-[11px] text-text-tertiary">
          {hit.inici != null && (
            <span className="inline-flex items-center gap-4 h-[22px] px-7 rounded-pill bg-slate-900/[0.06] text-text-primary font-semibold tabular-nums">
              <Play size={10} className="fill-current" aria-hidden />
              {formatTemps(hit.inici)}
              <span className="sr-only"> del vídeo</span>
            </span>
          )}
          {!dinsPle && hit.tipus !== "ple" && hit.tipus !== "decret" && ple && <span className="font-medium text-text-secondary">{ple}</span>}
          {!dinsPle && hit.tipus !== "ple" && hit.tipus !== "decret" && hit.titol && (
            <span className="truncate max-w-full sm:max-w-[360px]">{hit.titol}</span>
          )}
          {hit.tipus === "ple" && ple && hit.titol && <span className="truncate max-w-full sm:max-w-[420px]">{hit.titol}</span>}
          {data && <span>{data}</span>}
          {hit.coincidencia === "semantica" && (
            <span className="text-text-tertiary italic" title="No conté les paraules exactes, però en parla">
              per significat
            </span>
          )}
        </span>
      </span>
    </Link>
  );
});

export function HitSkeleton() {
  return (
    <div className="flex gap-12 p-14 rounded-card border border-border bg-surface" aria-hidden>
      <Skeleton className="w-[32px] h-[32px] rounded-full shrink-0" />
      <div className="flex-1 space-y-8">
        <div className="flex items-center gap-8">
          <Skeleton className="w-[140px] h-[14px]" />
          <Skeleton className="w-[60px] h-[14px] rounded-pill ml-auto" />
        </div>
        <Skeleton className="w-full h-[13px]" />
        <Skeleton className="w-4/5 h-[13px]" />
        <Skeleton className="w-[180px] h-[12px]" />
      </div>
    </div>
  );
}
