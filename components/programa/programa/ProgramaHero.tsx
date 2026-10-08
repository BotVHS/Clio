"use client";

import Link from "next/link";
import { CalendarClock, ClipboardList, FileText, ListChecks, MapPin, Plus, UserRound, Vote, CheckCircle, Layers } from "lucide-react";
import { PROGRAMA_ESTAT_LABEL } from "@/lib/programa/constants";
import type { ProgramaDetall, PuntResum, TaulerDTO } from "@/lib/programa/types";
import { CompletesaAnell, formatData } from "../ui";
import { EstatsBar, HERO_CHIP, HERO_CHIP_SOFT, HeroShell, diesFins, pct, textCompteEnrere, useRutesPrograma } from "./shared";

function KpiHero({ label, children, icon: I }: { label: string; children: React.ReactNode; icon: typeof Layers }) {
  return (
    <div className="bg-white/10 border border-white/10 rounded-card px-12 py-10 min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/60 flex items-center gap-5"><I size={11} aria-hidden />{label}</p>
      <div className="mt-4 text-white">{children}</div>
    </div>
  );
}

export function ProgramaHero({
  programa, punts, tauler, onNouPunt,
}: {
  programa: ProgramaDetall;
  punts: PuntResum[] | undefined;
  tauler: TaulerDTO | undefined;
  onNouPunt: () => void;
}) {
  const rutes = useRutesPrograma();
  const cap = programa.capacitats;
  const perEstat = tauler?.punts.perEstat ?? programa.puntsPerEstat;
  const total = (tauler?.punts.total ?? programa.totalPunts) - (perEstat.DESCARTAT ?? 0);
  const aprovats = perEstat.APROVAT ?? 0;
  const completesa = tauler?.punts.completesaMitjana ?? programa.completesaMitjana;
  const dies = diesFins(programa.dataEleccions);
  const compte = textCompteEnrere(programa.dataEleccions);
  const nPunts = punts ? punts.filter((p) => p.estat !== "DESCARTAT").length : total;

  return (
    <HeroShell gran>
      <div className="space-y-16">
        <div className="flex items-center gap-8 flex-wrap">
          <span className={HERO_CHIP}>
            <ClipboardList size={11} aria-hidden />
            Programa electoral
          </span>
          <span className={HERO_CHIP_SOFT}>{PROGRAMA_ESTAT_LABEL[programa.estat]}</span>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end gap-16">
          <div className="flex-1 min-w-0 space-y-10">
            {/* L'h1 és el nom de l'espai (layout del municipi) */}
            <h2 className="text-[22px] sm:text-[24px] font-bold text-white leading-tight">{programa.titol}</h2>
            {programa.lema && <p className="text-[14px] text-white/85 italic">«{programa.lema}»</p>}
            <div className="flex flex-wrap gap-x-18 gap-y-6 text-[12px] text-white/80">
              {programa.espai?.nom && (
                <span className="flex items-center gap-6"><MapPin size={12} className="text-white/60" aria-hidden />{programa.espai.nom}</span>
              )}
              <span className="flex items-center gap-6">
                <Vote size={12} className="text-white/60" aria-hidden />
                Eleccions {programa.eleccioAny}{programa.dataEleccions ? ` · ${formatData(programa.dataEleccions, { day: "numeric", month: "long", year: "numeric" })}` : ""}
              </span>
              {programa.capLlistaNom && (
                <span className="flex items-center gap-6"><UserRound size={12} className="text-white/60" aria-hidden />Cap de llista: {programa.capLlistaNom}</span>
              )}
            </div>
          </div>
          {compte && (
            <div className="flex lg:flex-col items-baseline lg:items-end gap-8 lg:gap-2">
              {dies != null && dies > 0 ? (
                <>
                  <span className="text-[34px] font-bold text-white leading-none tabular-nums">{dies.toLocaleString("ca-ES")}</span>
                  <span className="text-[11px] text-white/65 uppercase tracking-wider">{dies === 1 ? "dia per a les eleccions" : "dies per a les eleccions"}</span>
                </>
              ) : (
                <span className="flex items-center gap-6 text-[13px] font-semibold text-white"><CalendarClock size={14} aria-hidden />{compte}</span>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
          <KpiHero label="Punts" icon={Layers}>
            <p className="text-[20px] font-bold tabular-nums leading-tight">{nPunts}</p>
            <EstatsBar perEstat={perEstat} height={4} onDark ometreDescartats className="mt-6" />
          </KpiHero>
          <KpiHero label="Aprovats" icon={CheckCircle}>
            <p className="text-[20px] font-bold tabular-nums leading-tight">
              {aprovats}<span className="text-[13px] font-medium text-white/60"> / {total}</span>
            </p>
            <p className="text-[11px] text-white/65 mt-2">{pct(aprovats, total)}% del programa</p>
          </KpiHero>
          <KpiHero label="Completesa mitjana" icon={ListChecks}>
            <div className="flex items-center gap-10">
              <CompletesaAnell value={completesa} size={38} onDark />
              <p className="text-[11px] text-white/65 leading-snug">dels punts actius</p>
            </div>
          </KpiHero>
          <KpiHero label="Mesures acceptades" icon={ListChecks}>
            <p className="text-[20px] font-bold tabular-nums leading-tight">
              {tauler ? tauler.mesures.acceptades : "—"}
              {tauler && <span className="text-[13px] font-medium text-white/60"> / {tauler.mesures.total}</span>}
            </p>
            {tauler && tauler.mesures.destacades > 0 && <p className="text-[11px] text-white/65 mt-2">{tauler.mesures.destacades} compromisos estrella</p>}
          </KpiHero>
        </div>

        {(cap.editar || cap.exportar) && (
          <div className="flex flex-wrap gap-8 pt-2">
            {cap.editar && (
              <button
                type="button"
                onClick={onNouPunt}
                className="inline-flex items-center gap-6 px-14 py-8 text-[13px] font-semibold rounded-small bg-white text-slate-800 hover:bg-white/90 shadow-sm active:scale-[0.97] transition-all"
                title="Nou punt (N)"
              >
                <Plus size={14} aria-hidden /> Nou punt
                <kbd className="hidden sm:inline text-[10px] font-mono text-slate-500 border border-slate-200 rounded px-4 ml-2">N</kbd>
              </button>
            )}
            {cap.exportar && (
              <Link
                href={rutes.documentPrograma(programa.id, "document=programa_complet")}
                className="inline-flex items-center gap-6 px-14 py-8 text-[13px] font-medium rounded-small bg-white/10 text-white border border-white/20 hover:bg-white/15 transition-colors"
              >
                <FileText size={14} aria-hidden /> Document del programa
              </Link>
            )}
          </div>
        )}
      </div>
    </HeroShell>
  );
}
