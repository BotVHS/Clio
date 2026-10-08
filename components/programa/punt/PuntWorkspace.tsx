"use client";

/**
 * Espai de treball d'un punt del programa electoral.
 * Orquestra: dades, pestanyes (?tab=), dreceres de teclat, barra lateral,
 * mode sessió i el modal de l'assistent IA.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, ChevronDown, ChevronUp, FileCheck, Lightbulb, ListChecks, MessagesSquare, Newspaper, ClipboardList, SlidersHorizontal, Users, Activity, AlertCircle,
} from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useRutesPrograma } from "@/components/programa/programa/shared";
import { ApiError, qk, useActualitzarPunt, useAssignables, useElements, usePrograma, usePunt } from "@/lib/hooks-programa";
import { TIPUS_PER_PESTANYA, type TipusElementT } from "@/lib/programa/tipus";
import type { PuntDetall } from "@/lib/programa/types";
import { Tabs, esCampEditable, type TabDef } from "../ui";
import { IAOperacioModal } from "../IAOperacioModal";
import { PuntBanners, PuntHero } from "./PuntHero";
import { PuntSidebar } from "./PuntSidebar";
import { PuntProvider, PUNT_TABS, esPuntTab, type EsborranyIA, type PeticioIA, type PuntTab } from "./PuntContext";
import { FitxaTab } from "./tabs/FitxaTab";
import { IdeesTab } from "./tabs/IdeesTab";
import { MesuresTab } from "./tabs/MesuresTab";
import { EscoltaTab } from "./tabs/EscoltaTab";
import { EntornTab } from "./tabs/EntornTab";
import { ArgumentariTab } from "./tabs/ArgumentariTab";
import { TextDefinitiuTab } from "./tabs/TextDefinitiuTab";
import { SeguimentTab } from "./tabs/SeguimentTab";

const TAB_META: Record<PuntTab, { label: string; icon: TabDef<PuntTab>["icon"] }> = {
  fitxa: { label: "Fitxa i diagnosi", icon: ClipboardList },
  idees: { label: "Pluja d'idees", icon: Lightbulb },
  mesures: { label: "Mesures i propostes", icon: ListChecks },
  escolta: { label: "Escolta i entitats", icon: Users },
  entorn: { label: "Entorn i context", icon: Newspaper },
  argumentari: { label: "Argumentari i riscos", icon: MessagesSquare },
  "text-definitiu": { label: "Text definitiu", icon: FileCheck },
  seguiment: { label: "Seguiment", icon: Activity },
};

function comptaPestanya(punt: PuntDetall, tab: PuntTab): number | undefined {
  if (tab === "text-definitiu") return undefined;
  const tipus = (TIPUS_PER_PESTANYA as Record<string, TipusElementT[]>)[tab] ?? [];
  let n = 0;
  for (const t of tipus) {
    const c = punt.comptadorsPerTipus[t] ?? {};
    for (const [estat, v] of Object.entries(c)) if (estat !== "DESCARTAT") n += v ?? 0;
  }
  return n;
}

export function PuntSkeleton() {
  return (
    <div className="max-w-6xl space-y-16" aria-busy="true" aria-label="Carregant el punt">
      <Skeleton className="w-[180px] h-[14px]" />
      <div className="h-[240px] rounded-card bg-gradient-to-br from-slate-300 via-slate-300 to-slate-400 animate-pulse" />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-24 space-y-16 lg:space-y-0">
        <div className="space-y-16">
          <Skeleton className="w-full h-[40px]" />
          <Skeleton className="w-full h-[180px] rounded-card" />
          <Skeleton className="w-full h-[140px] rounded-card" />
        </div>
        <div className="hidden lg:block space-y-12">
          <Skeleton className="w-full h-[260px] rounded-card" />
          <Skeleton className="w-full h-[180px] rounded-card" />
        </div>
      </div>
    </div>
  );
}

export function PuntWorkspace({ programaId, puntId }: { programaId: string; puntId: string }) {
  const rutes = useRutesPrograma();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const { data: session } = useSession();
  const { success, error } = useToast();
  const puntQ = usePunt(puntId);
  const programaQ = usePrograma(programaId);
  const filtre = useMemo(() => ({ puntId, relacionats: true }), [puntId]);
  const elementsQ = useElements(programaId, filtre);
  const assignablesQ = useAssignables(programaId);
  const actualitzarPunt = useActualitzarPunt(puntId, programaId);

  const tabParam = sp.get("tab");
  const tab: PuntTab = esPuntTab(tabParam) ? tabParam : "fitxa";
  const [ia, setIa] = useState<(PeticioIA & { key: number }) | null>(null);
  const [esborrany, setEsborrany] = useState<EsborranyIA | null>(null);
  const [detallsMobil, setDetallsMobil] = useState(false);
  const [modeSessio, setModeSessio] = useState(false);
  const [editarTitol, setEditarTitol] = useState(0);
  const [focusIdea, setFocusIdea] = useState(0);

  const anarA = useCallback((t: PuntTab, extra?: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    p.set("tab", t);
    if (t !== "mesures") p.delete("mesura");
    if (extra) for (const [k, v] of Object.entries(extra)) { if (v == null) p.delete(k); else p.set(k, v); }
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  }, [sp, router, pathname]);

  useEffect(() => { if (tab !== "idees" && modeSessio) setModeSessio(false); }, [tab, modeSessio]);

  // Dreceres: 1–8 pestanyes, E editar títol, I nova idea (mai Ctrl/Cmd/Alt)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (esCampEditable(e.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= PUNT_TABS.length) { e.preventDefault(); anarA(PUNT_TABS[n - 1]); return; }
      if (e.key === "e" || e.key === "E") { e.preventDefault(); setEditarTitol((x) => x + 1); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      if (e.key === "i" || e.key === "I") { e.preventDefault(); if (tab !== "idees") anarA("idees"); setFocusIdea((x) => x + 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [anarA, tab]);

  const onConflicte = useCallback(() => {
    error("Algú altre ha modificat aquest punt. S'han carregat els canvis més recents.");
    qc.invalidateQueries({ queryKey: qk.punt(puntId) });
  }, [error, qc, puntId]);

  const obrirIA = useCallback((p: PeticioIA) => setIa({ ...p, key: Date.now() }), []);
  const tancarIA = useCallback(() => setIa(null), []);

  const punt = puntQ.data;

  if (puntQ.isLoading) return <PuntSkeleton />;
  if (!punt) {
    const e = puntQ.error;
    const noTrobat = e instanceof ApiError && (e.status === 404 || e.code === "NOT_FOUND");
    const prohibit = e instanceof ApiError && e.status === 403;
    return (
      <div className="max-w-[560px] mx-auto py-40 text-center space-y-12">
        <div className="w-[48px] h-[48px] mx-auto rounded-card border border-border bg-background flex items-center justify-center text-text-tertiary"><AlertCircle size={22} aria-hidden /></div>
        <p className="text-[15px] font-semibold text-text-primary">{noTrobat ? "Punt no trobat" : prohibit ? "No tens accés a aquest punt" : "No s'ha pogut carregar el punt"}</p>
        <p className="text-[13px] text-text-secondary">{noTrobat ? "Potser s'ha eliminat o l'enllaç no és correcte." : e instanceof Error ? e.message : ""}</p>
        <div className="flex justify-center gap-12">
          {!noTrobat && !prohibit && <button onClick={() => puntQ.refetch()} className="text-[13px] text-brand underline">Tornar-ho a provar</button>}
          <Link href={rutes.programa(programaId, "punts")} className="text-[13px] text-brand underline">Tornar al programa</Link>
        </div>
      </div>
    );
  }

  const tabs: TabDef<PuntTab>[] = PUNT_TABS.map((k) => ({ key: k, label: TAB_META[k].label, icon: TAB_META[k].icon, count: comptaPestanya(punt, k) }));
  const elements = elementsQ.data?.items ?? [];
  const sessioAmple = modeSessio && tab === "idees";

  const desaDirecte = async (body: Record<string, unknown>): Promise<boolean> => {
    try {
      await actualitzarPunt.mutateAsync({ ...body, versio: qc.getQueryData<PuntDetall>(qk.punt(puntId))?.versio });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === "CONFLICTE") onConflicte();
      else error(e instanceof Error ? e.message : "No s'ha pogut desar");
      return false;
    }
  };

  /** Comportament per defecte dels resultats IA llançats des de la barra lateral. */
  const defaultResultat = (op: PeticioIA["operacio"]) => (r: Record<string, unknown>) => {
    if (op === "diagnosi" && typeof r.text === "string") {
      desaDirecte({ diagnosi: r.text }).then((ok) => { if (ok) { success("Diagnosi actualitzada"); anarA("fitxa"); } });
    } else if (op === "redactar_definitiu" && typeof r.text === "string") {
      setEsborrany({ text: r.text, avisos: Array.isArray(r.avisos) ? (r.avisos as string[]) : [] });
      anarA("text-definitiu");
    } else if (op === "missatges" && typeof r.missatgeClau === "string" && !("creats" in r)) {
      desaDirecte({ missatgeClau: r.missatgeClau });
    }
  };

  let contingut: React.ReactNode;
  switch (tab) {
    case "idees": contingut = <IdeesTab focusSignal={focusIdea} modeSessio={modeSessio} setModeSessio={setModeSessio} />; break;
    case "mesures": contingut = <MesuresTab />; break;
    case "escolta": contingut = <EscoltaTab />; break;
    case "entorn": contingut = <EntornTab />; break;
    case "argumentari": contingut = <ArgumentariTab />; break;
    case "text-definitiu": contingut = <TextDefinitiuTab />; break;
    case "seguiment": contingut = <SeguimentTab />; break;
    default: contingut = <FitxaTab />;
  }

  return (
    <PuntProvider
      punt={punt}
      programaId={programaId}
      puntId={puntId}
      userId={session?.user?.id ?? null}
      elements={elements}
      elementsLoading={elementsQ.isLoading}
      elementsError={elementsQ.isError}
      refetchElements={() => elementsQ.refetch()}
      filtre={filtre}
      assignables={assignablesQ.data ?? []}
      obrirIA={obrirIA}
      anarA={anarA}
      esborranyDefinitiu={esborrany}
      setEsborranyDefinitiu={setEsborrany}
      onConflicte={onConflicte}
      onError={error}
    >
      <div className={sessioAmple ? "space-y-16" : "max-w-6xl space-y-16"}>
        <Link href={rutes.programa(programaId, "punts")} className="flex items-center gap-6 text-[13px] text-text-tertiary hover:text-text-primary transition-colors w-fit max-w-full">
          <ArrowLeft size={14} aria-hidden />
          <span className="truncate">{programaQ.data?.titol ?? "Programa electoral"}</span>
        </Link>

        <PuntHero editarTitolSignal={editarTitol} />
        <PuntBanners />

        {/* Mòbil: detalls i accions plegables */}
        {!sessioAmple && (
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setDetallsMobil((v) => !v)}
              aria-expanded={detallsMobil}
              className="w-full flex items-center justify-between gap-8 px-14 py-10 rounded-card border border-border bg-surface hover:bg-background text-[12px] font-medium text-text-secondary hover:text-text-primary transition-all"
            >
              <span className="flex items-center gap-8"><SlidersHorizontal size={12} aria-hidden />Detalls i accions</span>
              {detallsMobil ? <ChevronUp size={12} aria-hidden /> : <ChevronDown size={12} aria-hidden />}
            </button>
            {detallsMobil && <div className="mt-12"><PuntSidebar /></div>}
          </div>
        )}

        <div className={sessioAmple ? "" : "lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-24 lg:items-start"}>
          <div className="min-w-0 space-y-16">
            <Tabs tabs={tabs} active={tab} onChange={(k) => anarA(k)} ariaLabel="Seccions del punt" />
            <div role="tabpanel" aria-label={TAB_META[tab].label}>{contingut}</div>
          </div>
          {!sessioAmple && (
            <aside className="hidden lg:block lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-88px)] lg:overflow-y-auto hide-scrollbar pb-16" aria-label="Detalls i accions del punt">
              <PuntSidebar />
            </aside>
          )}
        </div>
      </div>

      {ia && (
        <IAOperacioModal
          key={ia.key}
          open
          onClose={tancarIA}
          ambit={{ punt: puntId }}
          operacio={ia.operacio}
          params={ia.params}
          titol={ia.titol ?? ia.operacio}
          descripcio={ia.descripcio}
          programaId={programaId}
          puntId={puntId}
          onResultat={ia.onResultat ?? defaultResultat(ia.operacio)}
        />
      )}
    </PuntProvider>
  );
}
