"use client";

/**
 * Targeta «Agenda parlamentària» de l'Inici: properes sessions (14 dies) del
 * Ple i de les comissions, amb les dels òrgans on som destacades.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays } from "lucide-react";
import { useParlament } from "../ParlamentContext";
import { ErrorState, SectionCard } from "../ui";
import { SessioCard } from "../ui/viz";
import { avuiIso, sessioAEvent, useAgenda } from "./dades";

const LINK_CLS = "inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:text-brand-hover rounded-[4px] hover:underline underline-offset-2";
const MAX = 5;

export function AgendaInici() {
  const { apiBase, basePath, can } = useParlament();
  const veu = can("agenda") || can("plens") || can("comissions");
  const agenda = useAgenda(apiBase, { desde: avuiIso(), dies: 14, nostres: false }, veu);
  const router = useRouter();
  if (!veu) return null;

  const sessions = (agenda.data?.sessions ?? []).filter((s) => s.estat !== "SUSPESA" && s.organTipus !== "MESA" && s.organTipus !== "PONENCIA");
  // Primer el Ple i els òrgans on som; després la resta
  const ordenades = [...sessions].sort((a, b) => Number(b.organTipus === "PLE" || b.nostre) - Number(a.organTipus === "PLE" || a.nostre) || a.data.localeCompare(b.data));
  const mostrades = ordenades.slice(0, MAX).sort((a, b) => a.data.localeCompare(b.data));

  return (
    <SectionCard
      title="Agenda parlamentària"
      icon={<CalendarDays size={15} />}
      description="Properes sessions (14 dies)"
      actions={can("agenda") ? <Link href={`${basePath}/agenda`} className={LINK_CLS}>Tota l&apos;agenda <ArrowRight size={13} aria-hidden /></Link> : undefined}
    >
      {agenda.isError ? (
        <ErrorState compact title="No s'ha pogut carregar l'agenda" onRetry={() => agenda.refetch()} />
      ) : agenda.isLoading ? (
        <div className="space-y-8" aria-busy="true" aria-label="Carregant l'agenda">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[64px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      ) : mostrades.length === 0 ? (
        <p className="text-[12.5px] text-text-secondary">
          No hi ha cap sessió convocada en els propers 14 dies. L&apos;agenda es publica habitualment el divendres anterior i es sincronitza cada hora.
        </p>
      ) : (
        <div className="space-y-8">
          {mostrades.map((s) => {
            const e = sessioAEvent(s, basePath);
            const dia = new Date(s.data).toLocaleDateString("ca-ES", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Madrid" });
            return <SessioCard key={s.id} e={{ ...e, titol: `${dia} · ${s.organNom}` }} grupPropi={agenda.data?.grupPropi} maxPunts={2} onOpen={(x) => x.href && router.push(x.href)} />;
          })}
          {sessions.length > MAX && (
            <p className="text-[11.5px] text-text-tertiary">
              +{sessions.length - MAX} sessions més
            </p>
          )}
        </div>
      )}
    </SectionCard>
  );
}
