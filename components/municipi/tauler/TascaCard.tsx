"use client";

import { memo } from "react";
import { AlignLeft, Landmark, ListChecks, MessageSquare } from "lucide-react";
import { TIPUS_META, clauTasca, type TascaDTO } from "@/lib/municipi-tauler";
import { AvatarStack, DataLimitChip, EtiquetaChip, PrioritatIcon, PuntsPill, TipusIcon } from "./ui";

export const DRAG_MIME = "application/x-clio-tasca";

/**
 * Targeta del tauler i del backlog. Arrossegable (HTML5 DnD); el clic obre el
 * detall. En mode `compacta` (files del backlog) es mostra en una línia.
 */
export const TascaCard = memo(function TascaCard({
  tasca,
  slug,
  finalitzada,
  draggable,
  dragging,
  onOpen,
  onDragStart,
  onDragEnd,
}: {
  tasca: TascaDTO;
  slug: string;
  finalitzada: boolean;
  draggable: boolean;
  dragging?: boolean;
  onOpen: (id: string) => void;
  onDragStart?: (id: string) => void;
  onDragEnd?: () => void;
}) {
  const sub = tasca.subtasques;
  return (
    <div
      role="button"
      tabIndex={0}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_MIME, tasca.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStart?.(tasca.id);
      }}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(tasca.id)}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(tasca.id))}
      className={`group relative bg-surface rounded-[10px] border border-border shadow-card pl-12 pr-10 py-10 cursor-pointer select-none
        transition-all duration-150 hover:shadow-card-hover hover:-translate-y-[1px] hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40
        ${dragging ? "opacity-40 rotate-[1deg]" : ""} ${finalitzada ? "bg-slate-50/60" : ""}`}
    >
      {/* Barra d'accent pel tipus */}
      <span className={`absolute left-0 top-10 bottom-10 w-[3px] rounded-r-full ${TIPUS_META[tasca.tipus].accent}`} />

      <div className="flex items-center gap-6 mb-6">
        <TipusIcon tipus={tasca.tipus} size={11} />
        <span className={`text-[11px] font-semibold tabular-nums ${finalitzada ? "text-text-tertiary line-through" : "text-text-tertiary"}`}>
          {clauTasca(slug, tasca.numero)}
        </span>
        <span className="ml-auto flex items-center gap-4">
          <PrioritatIcon prioritat={tasca.prioritat} size={13} />
          <PuntsPill punts={tasca.punts} />
        </span>
      </div>

      <p className={`text-[13px] font-medium leading-snug break-words ${finalitzada ? "text-text-secondary" : "text-text-primary"}`}>
        {tasca.titol}
      </p>

      {tasca.etiquetes.length > 0 && (
        <div className="flex flex-wrap gap-4 mt-8">
          {tasca.etiquetes.slice(0, 4).map((e) => <EtiquetaChip key={e} text={e} />)}
          {tasca.etiquetes.length > 4 && <span className="text-[10px] text-text-tertiary">+{tasca.etiquetes.length - 4}</span>}
        </div>
      )}

      {sub.total > 0 && (
        <div className="mt-8 flex items-center gap-6">
          <span className="flex-1 h-[4px] rounded-full bg-slate-200/80 overflow-hidden">
            <span
              className={`block h-full rounded-full ${sub.fetes === sub.total ? "bg-emerald-500" : "bg-sky-500"}`}
              style={{ width: `${(sub.fetes / sub.total) * 100}%` }}
            />
          </span>
          <span className="flex items-center gap-3 text-[10px] font-semibold text-text-tertiary tabular-nums">
            <ListChecks size={11} /> {sub.fetes}/{sub.total}
          </span>
        </div>
      )}

      <div className="flex items-center gap-8 mt-8 min-h-[22px]">
        <DataLimitChip dataLimit={tasca.dataLimit} finalitzada={finalitzada} />
        {tasca.teDescripcio && <AlignLeft size={12} className="text-text-tertiary" aria-label="Té descripció" />}
        {tasca.teDecret && <Landmark size={12} className="text-text-tertiary" aria-label="Vinculada a un decret" />}
        {tasca.comentaris > 0 && (
          <span className="flex items-center gap-3 text-[10px] font-semibold text-text-tertiary tabular-nums">
            <MessageSquare size={11} /> {tasca.comentaris}
          </span>
        )}
        <span className="ml-auto">
          <AvatarStack membres={tasca.assignats} size={22} />
        </span>
      </div>
    </div>
  );
});
