"use client";

/**
 * Targeta del punt de l'ordre del dia que s'està debatent: títol, tràmit,
 * resultat amb la barra de vots, qui hi intervé i navegació al punt
 * anterior / següent.
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { StatusBadge } from "../ui";
import { resultatPunt, TipologiaBadge, VoteBar } from "../ui/viz";
import { etiquetaPunt, formatDur, nomPunt, type PuntResolt } from "./logica";
import { AvatarPila } from "./Orador";
import type { VisorOrador } from "./tipus";

export function PuntEnCurs({
  punt,
  enCurs,
  anterior,
  seguent,
  oradors,
  onSalta,
  cambra,
  className = "",
}: {
  cambra?: { total: number; majoria?: number };
  punt: PuntResolt;
  /** El punt sona ara (si no, és el primer punt, a punt de començar) */
  enCurs: boolean;
  anterior: PuntResolt | null;
  seguent: PuntResolt | null;
  oradors: VisorOrador[];
  onSalta: (p: PuntResolt) => void;
  className?: string;
}) {
  const r = punt.resultat ? resultatPunt(punt.resultat) : null;
  const durada = punt.iniciR !== null && punt.fiR !== null ? (punt.fiR as number) - (punt.iniciR as number) : null;
  const nav = "inline-flex items-center gap-4 h-[32px] px-8 rounded-small text-[12px] font-semibold text-text-secondary hover:bg-background hover:text-text-primary disabled:opacity-35 disabled:pointer-events-none";
  return (
    <section aria-label="Punt de l'ordre del dia en curs" className={`bg-surface rounded-card border border-border shadow-card px-14 sm:px-16 py-12 ${className}`}>
      <div className="flex items-center gap-8">
        <p className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary mr-auto">{enCurs ? "Punt en curs" : "Primer punt"}</p>
        <button type="button" className={nav} disabled={!anterior} onClick={() => anterior && onSalta(anterior)} aria-label={anterior ? `Anar al ${nomPunt(anterior).toLowerCase()}` : "No hi ha punt anterior"}>
          <ChevronLeft size={14} aria-hidden /> Anterior
        </button>
        <button type="button" className={nav} disabled={!seguent} onClick={() => seguent && onSalta(seguent)} aria-label={seguent ? `Anar al ${nomPunt(seguent).toLowerCase()}` : "No hi ha punt següent"}>
          Següent <ChevronRight size={14} aria-hidden />
        </button>
      </div>
      <div className="mt-8 grid grid-cols-[28px_1fr] gap-x-10">
        <span
          className={`w-[28px] h-[28px] rounded-full inline-flex items-center justify-center text-[12px] font-bold tabular-nums ${punt.propi ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300" : "bg-brand text-white"}`}
          aria-hidden
        >
          {etiquetaPunt(punt)}
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-text-primary leading-snug">{punt.titol}</p>
          <div className="flex flex-wrap items-center gap-x-8 gap-y-4 mt-6">
            {(punt.tipologia || punt.numExpedient) && <TipologiaBadge valor={punt.tipologia ?? punt.numExpedient} compact />}
            {punt.tramit && <span className="text-[12px] text-text-secondary">{punt.tramit}</span>}
            {durada !== null && durada > 0 && <span className="text-[12px] text-text-tertiary tabular-nums">{formatDur(durada)} de debat</span>}
            {punt.propi && <span className="text-[10px] font-bold uppercase tracking-[0.8px] text-amber-800">Iniciativa pròpia</span>}
          </div>
          {(r || oradors.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-12 gap-y-8 mt-10">
              {r && (
                <StatusBadge tone={r.tone} dot size="xs">
                  {r.label}
                </StatusBadge>
              )}
              {punt.vots && <VoteBar
                  vots={punt.vots}
                  total={cambra?.total ?? punt.vots.favor + punt.vots.contra + punt.vots.abstencio}
                  marker={cambra?.majoria ? { value: cambra.majoria, label: `Majoria absoluta: ${cambra.majoria}` } : undefined} className="flex-1 min-w-[180px] max-w-[320px]" />}
              {oradors.length > 0 && (
                <span className="ml-auto">
                  <AvatarPila oradors={oradors} max={7} size={26} />
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
