"use client";

import Link from "next/link";
import { CalendarClock, CheckSquare, Lightbulb, ListChecks, MessageSquare, Sparkles } from "lucide-react";
import type { PuntResum } from "@/lib/programa/types";
import { Avatar, EstatPuntChip, PrioritatChip, ProgressBar, PUNT_ESTAT_CFG, esVencuda, fa, formatData, CHIP } from "../ui";
import { useRutesPrograma } from "./shared";

export function CodiChip({ codi }: { codi: string }) {
  return <span className="text-[11px] text-text-tertiary font-mono bg-background px-6 py-[2px] rounded border border-border">{codi}</span>;
}

export function DataLimitChip({ punt }: { punt: PuntResum }) {
  if (!punt.dataLimit) return null;
  const tancat = punt.estat === "APROVAT" || punt.estat === "DESCARTAT";
  const vencuda = !tancat && esVencuda(punt.dataLimit);
  return (
    <span className={`${CHIP} ${vencuda ? "text-red-700 bg-red-50 border-red-200" : "text-text-secondary bg-background border-border"}`} title={vencuda ? "Data límit vençuda" : "Data límit"}>
      <CalendarClock size={10} aria-hidden />
      {vencuda ? "Vençut · " : ""}{formatData(punt.dataLimit, { day: "numeric", month: "short" })}
    </span>
  );
}

function Comptador({ icon: I, n, label, total }: { icon: typeof Lightbulb; n: number; label: string; total?: number }) {
  return (
    <span className={`inline-flex items-center gap-4 tabular-nums ${n > 0 ? "text-text-secondary" : "text-text-tertiary/70"}`} title={label}>
      <I size={11} aria-hidden />
      <span className="sr-only">{label}: </span>
      {n}{total != null && <span className="text-text-tertiary">/{total}</span>}
    </span>
  );
}

/** Targeta de punt (vista Graella i Kanban). */
export function PuntCard({ punt, programaId, compacte = false }: { punt: PuntResum; programaId: string; compacte?: boolean }) {
  const rutes = useRutesPrograma();
  const c = punt.comptadors;
  return (
    <Link
      href={rutes.punt(programaId, punt.id)}
      className={`group block ${compacte ? "" : "h-full"} bg-surface border border-border border-l-[3px] ${PUNT_ESTAT_CFG[punt.estat].border} rounded-card shadow-card transition-all duration-150 hover:border-text-tertiary hover:shadow-card-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${compacte ? "p-12" : "p-14"} ${punt.estat === "DESCARTAT" ? "opacity-70" : ""}`}
    >
      <div className={`flex flex-col gap-8 ${compacte ? "" : "h-full"}`}>
        <div className="flex items-center gap-5 flex-wrap pr-[52px]">
          <CodiChip codi={punt.codi} />
          {!compacte && <EstatPuntChip estat={punt.estat} />}
          {punt.prioritat === "ALTA" && <PrioritatChip prioritat="ALTA" curt />}
          {c.pendentsRevisio > 0 && (
            <span className={`${CHIP} text-violet-700 bg-violet-50 border-violet-200`} title="Elements de l'assistent IA o MCP pendents de revisar">
              <Sparkles size={10} aria-hidden />{c.pendentsRevisio} per revisar
            </span>
          )}
          <DataLimitChip punt={punt} />
        </div>

        <p className={`font-semibold leading-snug text-text-primary group-hover:text-brand transition-colors ${compacte ? "text-[13px]" : "text-[14px]"}`}>{punt.titol}</p>
        {!compacte && punt.resum && <p className="text-[12px] text-text-secondary leading-relaxed line-clamp-2">{punt.resum}</p>}

        <div className="mt-auto space-y-8 pt-2">
          <div className="flex items-center gap-12 text-[11px]">
            <Comptador icon={Lightbulb} n={c.idees} label="Idees" />
            <Comptador icon={ListChecks} n={c.mesuresAcceptades} total={c.mesures} label="Mesures acceptades" />
            <Comptador icon={CheckSquare} n={c.tasquesObertes} label="Tasques obertes" />
            <Comptador icon={MessageSquare} n={c.comentarisOberts} label="Comentaris oberts" />
          </div>
          <div className="flex items-center gap-8">
            <ProgressBar value={punt.completesa} className="flex-1" color={punt.completesa >= 80 ? "bg-green-500" : punt.completesa >= 50 ? "bg-amber-500" : "bg-slate-500"} />
            <span className="text-[11px] font-semibold text-text-secondary tabular-nums w-[32px] text-right">{punt.completesa}%</span>
          </div>
          <div className="flex items-center gap-6 text-[11px] text-text-tertiary">
            {punt.responsable ? (
              <span className="flex items-center gap-5 min-w-0"><Avatar nom={punt.responsable.name} size={18} /><span className="truncate">{punt.responsable.name}</span></span>
            ) : (
              <span className="italic">Sense responsable</span>
            )}
            <span className="ml-auto whitespace-nowrap">{fa(punt.updatedAt)}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
