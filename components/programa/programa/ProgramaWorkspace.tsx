"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft, ClipboardCheck, FileText, Inbox, LayoutDashboard, Layers, Settings, Users, Ear, SearchX,
} from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError, usePrograma, usePunts, useTauler } from "@/lib/hooks-programa";
import type { EixDTO, ProgramaDetall, PuntResum, TaulerDTO } from "@/lib/programa/types";
import { EmptyState, Tabs, esCampEditable, type TabDef } from "../ui";
import { ErrorState, useRutesPrograma } from "./shared";
import { ProgramaHero } from "./ProgramaHero";
import { NouPuntModal } from "./NouPuntModal";
import { TaulerTab } from "./TaulerTab";
import { PuntsTab } from "./PuntsTab";
import { IdeesSafataTab } from "./IdeesSafataTab";
import { EscoltaTab } from "./EscoltaTab";
import { RevisioTab } from "./RevisioTab";
import { DocumentsTab } from "./DocumentsTab";
import { EquipTab } from "./EquipTab";
import { ConfiguracioTab } from "./ConfiguracioTab";

export type TabPrograma = "tauler" | "punts" | "idees" | "escolta" | "revisio" | "documents" | "equip" | "configuracio";
const TABS: TabPrograma[] = ["tauler", "punts", "idees", "escolta", "revisio", "documents", "equip", "configuracio"];

/** Context comú que reben totes les pestanyes del programa. */
export interface ProgramaCtx {
  programa: ProgramaDetall;
  punts: PuntResum[];
  puntsLoading: boolean;
  eixos: EixDTO[];
  tauler: TaulerDTO | undefined;
  params: { get: (k: string) => string | null };
  /** Actualitza paràmetres de la URL (null = treure). `tab` canvia de pestanya. */
  setParams: (patch: Record<string, string | null>) => void;
  obrirNouPunt: (eixId?: string | null) => void;
}

export function ProgramaWorkspace({ programaId }: { programaId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const rutes = useRutesPrograma();
  const { data: programa, isLoading, error, refetch } = usePrograma(programaId);
  const puntsQ = usePunts(programaId);
  const { data: tauler } = useTauler(programaId);
  const [nouPunt, setNouPunt] = useState<{ open: boolean; eixId?: string | null }>({ open: false });

  const tabParam = sp.get("tab") as TabPrograma | null;
  const tab: TabPrograma = tabParam && TABS.includes(tabParam) ? tabParam : "tauler";

  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(sp.toString());
      // Canviar de pestanya neteja els filtres de l'anterior
      if (patch.tab !== undefined && patch.tab !== (sp.get("tab") ?? "tauler")) {
        Array.from(next.keys()).forEach((k) => next.delete(k));
      }
      Object.keys(patch).forEach((k) => {
        const v = patch[k];
        if (v === null || v === "") next.delete(k);
        else next.set(k, v);
      });
      if (next.get("tab") === "tauler") next.delete("tab");
      const s = next.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [sp, router, pathname]
  );

  const obrirNouPunt = useCallback((eixId?: string | null) => setNouPunt({ open: true, eixId }), []);

  const cap = programa?.capacitats;

  // Drecera N = nou punt
  useEffect(() => {
    if (!cap?.editar) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || esCampEditable(e.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === "n" || e.key === "N") { e.preventDefault(); obrirNouPunt(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [cap?.editar, obrirNouPunt]);

  // La pestanya de configuració només per a qui pot gestionar
  useEffect(() => {
    if (programa && tab === "configuracio" && !programa.capacitats.gestionar) setParams({ tab: "tauler" });
  }, [programa, tab, setParams]);

  const back = (
    <Link href={rutes.llista(true)} className="flex items-center gap-6 text-[13px] text-text-tertiary hover:text-text-primary transition-colors w-fit print:hidden">
      <ArrowLeft size={14} aria-hidden />
      Programes electorals
    </Link>
  );

  if (isLoading) {
    return (
      <div className="max-w-6xl space-y-16">
        {back}
        <div className="rounded-card bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 px-28 py-24 space-y-14 shadow-card-md">
          <div className="h-[20px] w-[160px] bg-white/15 rounded-pill animate-pulse" />
          <div className="h-[28px] w-2/3 bg-white/15 rounded-small animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-[72px] bg-white/10 rounded-card animate-pulse" />)}
          </div>
        </div>
        <Skeleton className="h-[40px] w-full" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[160px] rounded-card" />)}
        </div>
      </div>
    );
  }

  if (error || !programa) {
    const noTrobat = error instanceof ApiError && (error.status === 404 || error.status === 403);
    return (
      <div className="max-w-6xl space-y-16">
        {back}
        {noTrobat ? (
          <EmptyState icon={SearchX} title={error.status === 403 ? "No tens accés a aquest programa" : "Programa no trobat"}>
            {error.status === 403
              ? "El teu rol en aquest municipi no inclou el permís «Programa electoral». Demana-ho a un administrador del municipi."
              : "Pot ser que s'hagi eliminat o que l'enllaç no sigui correcte."}
          </EmptyState>
        ) : (
          <ErrorState error={error} onRetry={() => refetch()} title="No s'ha pogut carregar el programa" />
        )}
      </div>
    );
  }

  const punts = puntsQ.data ?? [];
  const actius = punts.filter((p) => p.estat !== "DESCARTAT").length;
  const ctx: ProgramaCtx = {
    programa,
    punts,
    puntsLoading: puntsQ.isLoading,
    eixos: programa.eixos,
    tauler,
    params: sp,
    setParams,
    obrirNouPunt,
  };

  const tabs: TabDef<TabPrograma>[] = [
    { key: "tauler", label: "Tauler", icon: LayoutDashboard },
    { key: "punts", label: "Punts", icon: Layers, count: actius },
    { key: "idees", label: "Safata d'idees", icon: Inbox, count: tauler?.idees.safata },
    { key: "escolta", label: "Escolta", icon: Ear, count: tauler ? tauler.escolta.entitats + tauler.escolta.actes : undefined },
    { key: "revisio", label: "Per revisar", icon: ClipboardCheck, count: tauler?.pendentsRevisio.total },
    { key: "documents", label: "Documents", icon: FileText },
    { key: "equip", label: "Equip", icon: Users, count: programa.membres.length },
    { key: "configuracio", label: "Configuració", icon: Settings, hidden: !programa.capacitats.gestionar },
  ];

  return (
    <div className="max-w-6xl space-y-16">
      {back}
      <ProgramaHero programa={programa} punts={puntsQ.data} tauler={tauler} onNouPunt={() => obrirNouPunt()} />

      <Tabs<TabPrograma> tabs={tabs} active={tab} onChange={(k) => setParams({ tab: k })} ariaLabel="Seccions del programa" />

      <div role="tabpanel" aria-label={tabs.find((t) => t.key === tab)?.label}>
        {tab === "tauler" && <TaulerTab ctx={ctx} />}
        {tab === "punts" && <PuntsTab ctx={ctx} />}
        {tab === "idees" && <IdeesSafataTab ctx={ctx} />}
        {tab === "escolta" && <EscoltaTab ctx={ctx} />}
        {tab === "revisio" && <RevisioTab ctx={ctx} />}
        {tab === "documents" && <DocumentsTab ctx={ctx} />}
        {tab === "equip" && <EquipTab ctx={ctx} />}
        {tab === "configuracio" && programa.capacitats.gestionar && <ConfiguracioTab ctx={ctx} />}
      </div>

      <NouPuntModal
        open={nouPunt.open}
        onClose={() => setNouPunt({ open: false })}
        programaId={programa.id}
        eixos={programa.eixos}
        eixInicial={nouPunt.eixId}
      />
    </div>
  );
}
