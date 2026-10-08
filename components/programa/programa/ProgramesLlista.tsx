"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarClock, ClipboardList, Plus, UserRound, Vote } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useProgrames } from "@/lib/hooks-programa";
import type { ProgramaResum } from "@/lib/programa/types";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { CompletesaAnell, EmptyState, EstatProgramaChip, SectionHeader, fa } from "../ui";
import { EstatsBar, ErrorState, HeroShell, SkeletonGrid, diesFins, pct, textCompteEnrere, useRutesPrograma } from "./shared";
import { NouProgramaModal } from "./NouProgramaModal";

function ProgramaCard({ p }: { p: ProgramaResum }) {
  const rutes = useRutesPrograma();
  const actius = p.totalPunts - (p.puntsPerEstat.DESCARTAT ?? 0);
  const aprovats = p.puntsPerEstat.APROVAT ?? 0;
  const dies = diesFins(p.dataEleccions);
  const compte = textCompteEnrere(p.dataEleccions);
  return (
    <Link href={rutes.programa(p.id)} className="group block focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-card">
      <article className="h-full bg-surface border border-border rounded-card shadow-card p-16 transition-all duration-150 group-hover:border-text-tertiary group-hover:shadow-card-hover flex flex-col gap-12">
        <div className="flex items-center gap-6 flex-wrap">
          <EstatProgramaChip estat={p.estat} />
        </div>

        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold leading-snug text-text-primary group-hover:text-brand transition-colors">{p.titol}</h3>
          {p.lema && <p className="text-[12px] text-text-secondary italic mt-3 line-clamp-1">«{p.lema}»</p>}
        </div>

        <div className="flex items-center gap-12 text-[12px] text-text-secondary flex-wrap">
          <span className="flex items-center gap-5"><Vote size={12} className="text-slate-500" aria-hidden />Eleccions {p.eleccioAny}</span>
          {compte && (
            <span className={`flex items-center gap-5 font-medium ${dies != null && dies >= 0 && dies <= 60 ? "text-amber-700" : "text-text-secondary"}`}>
              <CalendarClock size={12} aria-hidden />{compte}
            </span>
          )}
        </div>

        <div className="mt-auto space-y-10">
          <EstatsBar perEstat={p.puntsPerEstat} height={6} ometreDescartats />
          <div className="flex items-center gap-12">
            <CompletesaAnell value={p.completesaMitjana} size={40} />
            <div className="flex-1 min-w-0 grid grid-cols-2 gap-8">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">Punts</p>
                <p className="text-[14px] font-bold text-text-primary tabular-nums">{actius}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">Aprovats</p>
                <p className="text-[14px] font-bold text-green-700 tabular-nums">{pct(aprovats, actius)}%<span className="text-[11px] font-medium text-text-tertiary ml-4">({aprovats})</span></p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-8 pt-10 border-t border-border text-[11px] text-text-tertiary">
            {p.capLlistaNom ? (
              <span className="flex items-center gap-5 min-w-0"><UserRound size={11} aria-hidden /><span className="truncate">Cap de llista: <span className="text-text-secondary font-medium">{p.capLlistaNom}</span></span></span>
            ) : (
              <span>Cap de llista per definir</span>
            )}
            <span className="ml-auto whitespace-nowrap">Actualitzat {fa(p.updatedAt)}</span>
          </div>
        </div>
      </article>
    </Link>
  );
}

/** Ordre: primer els no arxivats, després les eleccions més recents i el darrer actualitzat. */
function compara(a: ProgramaResum, b: ProgramaResum): number {
  const aa = a.estat === "ARXIVAT" ? 1 : 0;
  const ab = b.estat === "ARXIVAT" ? 1 : 0;
  if (aa !== ab) return aa - ab;
  if (a.eleccioAny !== b.eleccioAny) return b.eleccioAny - a.eleccioAny;
  return b.updatedAt.localeCompare(a.updatedAt);
}

export function ProgramesLlista() {
  const router = useRouter();
  const sp = useSearchParams();
  const { nom } = useMunicipi();
  const rutes = useRutesPrograma();
  const tots = sp.get("tots") === "1";
  const { data, isLoading, error, refetch } = useProgrames();
  const [nou, setNou] = useState(false);

  const programes = (data?.items ?? []).slice().sort(compara);
  const potCrear = !!data?.potCrear;
  // Normalment hi ha un programa per elecció: s'obre directament el més recent (?tots=1 mostra la llista)
  const recentId = programes.length > 0 ? programes[0].id : null;
  const redirigint = !tots && !!recentId;

  useEffect(() => {
    if (!isLoading && !error && !tots && recentId) router.replace(rutes.programa(recentId));
  }, [isLoading, error, tots, recentId, router, rutes]);

  const actius = programes.filter((p) => p.estat !== "ARXIVAT");
  const arxivats = programes.filter((p) => p.estat === "ARXIVAT");

  return (
    <div className="max-w-5xl space-y-16">
      <HeroShell>
        <div className="flex items-center gap-14 flex-wrap">
          <div className="w-[44px] h-[44px] rounded-card bg-white/15 backdrop-blur-sm flex items-center justify-center flex-shrink-0">
            <ClipboardList size={20} className="text-white" aria-hidden />
          </div>
          <div className="flex-1 min-w-[200px]">
            <h2 className="text-[20px] font-bold text-white leading-tight">Programa electoral</h2>
            <p className="text-[12px] text-white/70 mt-3">{nom} · Prepara, desenvolupa i aprova el programa municipal amb l&apos;equip</p>
          </div>
          <div className="hidden sm:flex flex-col items-end mr-8">
            <span className="text-[26px] font-bold text-white leading-none tabular-nums">{programes.length}</span>
            <span className="text-[10px] text-white/60 uppercase tracking-wider mt-2">{programes.length === 1 ? "Programa" : "Programes"}</span>
          </div>
          {potCrear && (
            <button
              type="button"
              onClick={() => setNou(true)}
              className="inline-flex items-center gap-6 px-14 py-8 text-[13px] font-semibold rounded-small bg-white text-slate-800 hover:bg-white/90 shadow-sm active:scale-[0.97] transition-all"
            >
              <Plus size={14} aria-hidden /> Nou programa
            </button>
          )}
        </div>
      </HeroShell>

      {isLoading || redirigint ? (
        <SkeletonGrid n={4} h={220} />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <>
          {programes.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="Encara no hi ha cap programa"
              action={potCrear ? <Button size="sm" onClick={() => setNou(true)}><Plus size={13} /> Crear el primer programa</Button> : undefined}
            >
              {potCrear
                ? `Crea el programa electoral de ${nom}: et proposarem uns eixos de partida i hi podran treballar els membres de l'espai amb el permís «Programa electoral».`
                : "Quan la coordinació del municipi creï el programa electoral, el veuràs aquí."}
            </EmptyState>
          ) : (
            <section className="space-y-12" aria-labelledby="h-programes">
              <h3 id="h-programes" className="sr-only">Programes</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                {actius.map((p) => <ProgramaCard key={p.id} p={p} />)}
              </div>
              {arxivats.length > 0 && (
                <div className="space-y-10 pt-8">
                  <SectionHeader title="Arxivats" count={arxivats.length} />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-12 opacity-80">
                    {arxivats.map((p) => <ProgramaCard key={p.id} p={p} />)}
                  </div>
                </div>
              )}
            </section>
          )}

        </>
      )}

      {potCrear && <NouProgramaModal open={nou} onClose={() => setNou(false)} anteriors={programes} />}
    </div>
  );
}
