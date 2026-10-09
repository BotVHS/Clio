"use client";

/**
 * Workspace d'una moció pròpia: capçalera (estat, terminis, accions), progrés
 * de la IA (polling cada 3 s mentre treballa) i sis pestanyes — Idea i
 * context, Redacció, Anàlisi, Debat, Comunicació i Resultat. La pestanya
 * activa es desa a l'URL (?pestanya=).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, FileSearch, Lightbulb, Megaphone, MessagesSquare, PenLine, RotateCcw, ScanSearch, Vote } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState } from "@/components/municipi/tauler/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { Segmentat } from "@/components/municipi/preparacio/ui";
import { PreparacioApiError, errorText } from "@/components/municipi/preparacio/usePreparacio";
import { CONFIG_MOCIONS_DEFECTE, OPERACIO_IA_INFO, type MocioPatch, type OperacioIA } from "@/lib/municipi-mocions-api";
import { useConfigMocions, useMocio, useOperacioIA, usePatchMocio } from "../useMocions";
import { ProgresIA } from "../ui";
import { MocioProvider, type EsborranyRedaccio, type MocioCtx } from "./context";
import { Capcalera } from "./Capcalera";
import { IAModal } from "./IAModal";
import { DossierModal } from "./DossierModal";
import { TabIdea } from "./TabIdea";
import { TabRedaccio } from "./TabRedaccio";
import { TabAnalisi } from "./TabAnalisi";
import { TabDebat } from "./TabDebat";
import { TabComunicacio } from "./TabComunicacio";
import { TabResultat } from "./TabResultat";

type Pestanya = "idea" | "redaccio" | "analisi" | "debat" | "comunicacio" | "resultat";
const PESTANYES: Pestanya[] = ["idea", "redaccio", "analisi", "debat", "comunicacio", "resultat"];

const PESTANYA_OPERACIO: Record<OperacioIA, Pestanya> = {
  REDACTAR: "redaccio",
  MILLORAR: "redaccio",
  ANALITZAR: "analisi",
  ESMENES: "analisi",
  ARGUMENTARI: "debat",
  COMUNICACIO: "comunicacio",
};

export function MocioWorkspace({ id }: { id: string }) {
  const { basePath, can } = useMunicipi();
  const potEditar = can("preparacio", "EDIT");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const q = useMocio(id);
  const m = q.data;
  const cfg = useConfigMocions();
  const config = cfg.data ?? CONFIG_MOCIONS_DEFECTE;
  const patch = usePatchMocio(id);
  const ia = useOperacioIA(id);
  const [iaModal, setIaModal] = useState<OperacioIA | null>(null);
  const [dossier, setDossier] = useState(false);
  const [esborrany, setEsborrany] = useState<EsborranyRedaccio | null>(null);
  const darreraPeticio = useRef<{ operacio: OperacioIA; instruccions?: string; minuts?: number } | null>(null);

  const demanada = params.get("pestanya") as Pestanya | null;
  const pestanya: Pestanya =
    demanada && PESTANYES.includes(demanada)
      ? demanada
      : m?.estat === "IDEA"
        ? "idea"
        : m?.estat === "PRESENTADA" || m?.estat === "DEBATUDA"
          ? "resultat"
          : "redaccio";
  const canviaPestanya = useCallback(
    (p: Pestanya) => {
      const sp = new URLSearchParams(params.toString());
      sp.set("pestanya", p);
      router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
    },
    [params, pathname, router]
  );

  const desa = useCallback(
    async (p: MocioPatch, ok?: string) => {
      try {
        await patch.mutateAsync(p);
        if (ok) toast.success(ok);
        return true;
      } catch (e) {
        toast.error(`No s'ha pogut desar: ${errorText(e)}`);
        return false;
      }
    },
    [patch, toast]
  );

  const llancaIA = useCallback(
    (d: { operacio: OperacioIA; instruccions?: string; minuts?: number }) => {
      darreraPeticio.current = d;
      ia.mutate(d, {
        onSuccess: () => {
          setIaModal(null);
          toast.success(`${OPERACIO_IA_INFO[d.operacio].label}: la IA hi treballa`);
        },
        onError: (e) => toast.error(errorText(e)),
      });
    },
    [ia, toast]
  );

  // Avís quan acaba una operació d'IA
  const iaEstat = m?.iaEstat ?? null;
  const anterior = useRef(iaEstat);
  useEffect(() => {
    const abans = anterior.current;
    anterior.current = iaEstat;
    if (abans !== "PROCESSANT" || !m) return;
    const op = m.iaOperacio;
    if (iaEstat === "COMPLETAT" && op) {
      const desti = PESTANYA_OPERACIO[op];
      toast.success(`${OPERACIO_IA_INFO[op].label}: fet`, desti !== pestanya ? { action: { label: "Mostra-ho", onClick: () => canviaPestanya(desti) } } : undefined);
    } else if (iaEstat === "ERROR") {
      toast.error("La IA no ha pogut completar l'operació");
    }
  }, [iaEstat, m, pestanya, toast, canviaPestanya]);

  const iaEnCurs = iaEstat === "PROCESSANT";
  const ctx: MocioCtx | null = useMemo(
    () =>
      m
        ? {
            m,
            config,
            potEditar,
            desa,
            desant: patch.isPending,
            obreIA: setIaModal,
            iaEnCurs,
            esborrany,
            setEsborrany,
          }
        : null,
    [m, config, potEditar, desa, patch.isPending, iaEnCurs, esborrany]
  );

  // Avisa abans de sortir de la pàgina amb una redacció sense desar
  useEffect(() => {
    if (!esborrany) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [esborrany]);

  if (q.isLoading) return <Esquelet />;
  if (q.isError || !m || !ctx) {
    const noTrobat = q.error instanceof PreparacioApiError && q.error.status === 404;
    return (
      <div className="max-w-3xl rounded-card border border-border bg-surface shadow-card">
        <EmptyState
          icon={noTrobat ? <FileSearch size={20} /> : <AlertCircle size={20} />}
          title={noTrobat ? "No s'ha trobat la moció" : "No s'ha pogut carregar la moció"}
          text={noTrobat ? "Potser s'ha eliminat o l'enllaç no és correcte." : errorText(q.error)}
          action={
            <div className="flex flex-wrap justify-center gap-8">
              <Link href={`${basePath}/preparacio/mocions`} className="inline-flex items-center h-[34px] px-14 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary hover:bg-slate-50">
                Torna a la llista
              </Link>
              {!noTrobat && (
                <ActionButton onClick={() => q.refetch()}>
                  <RotateCcw size={14} aria-hidden /> Torna-ho a provar
                </ActionButton>
              )}
            </div>
          }
        />
      </div>
    );
  }

  const operacioEnCurs = m.iaOperacio;
  const puntEnCurs = (p: Pestanya) => iaEnCurs && !!operacioEnCurs && PESTANYA_OPERACIO[operacioEnCurs] === p;
  const nContext = m.adjunts.length + m.context.textos.length + m.context.mocions.length;

  return (
    <MocioProvider value={ctx}>
      <div className="max-w-6xl space-y-16">
        <Capcalera onDossier={() => setDossier(true)} />

        <ProgresIA
          operacio={m.iaOperacio}
          fase={m.iaFase}
          enCurs={iaEnCurs}
          error={m.iaEstat === "ERROR" ? m.iaError ?? "Error desconegut" : null}
          potReintentar={potEditar && !!m.model}
          reintentant={ia.isPending}
          onReintenta={() => {
            const d = darreraPeticio.current?.operacio === m.iaOperacio ? darreraPeticio.current : m.iaOperacio ? { operacio: m.iaOperacio } : null;
            if (d) llancaIA(d);
          }}
        />

        <Segmentat<Pestanya>
          label="Seccions de la moció"
          valor={pestanya}
          onChange={canviaPestanya}
          opcions={[
            { id: "idea", label: "Idea i context", icon: Lightbulb, n: nContext || undefined },
            { id: "redaccio", label: esborrany ? "Redacció*" : "Redacció", icon: PenLine, n: m.acords.length || undefined, punt: puntEnCurs("redaccio") },
            { id: "analisi", label: "Anàlisi", icon: ScanSearch, punt: puntEnCurs("analisi") },
            { id: "debat", label: "Debat", icon: MessagesSquare, punt: puntEnCurs("debat") },
            { id: "comunicacio", label: "Comunicació", icon: Megaphone, punt: puntEnCurs("comunicacio") },
            { id: "resultat", label: "Resultat", icon: Vote },
          ]}
        />

        <div role="tabpanel" aria-label="Contingut de la pestanya">
          {pestanya === "idea" && <TabIdea />}
          {pestanya === "redaccio" && <TabRedaccio />}
          {pestanya === "analisi" && <TabAnalisi />}
          {pestanya === "debat" && <TabDebat />}
          {pestanya === "comunicacio" && <TabComunicacio />}
          {pestanya === "resultat" && <TabResultat />}
        </div>
      </div>

      <IAModal
        operacio={iaModal}
        onClose={() => setIaModal(null)}
        onLlanca={llancaIA}
        llancant={ia.isPending}
        minutsDefecte={m.argumentari?.intervencio.minuts ?? config.minutsIntervencio}
        avisRedaccio={!!esborrany}
      />
      <DossierModal id={m.id} open={dossier} onClose={() => setDossier(false)} />
    </MocioProvider>
  );
}

function Esquelet() {
  return (
    <div className="max-w-6xl space-y-16" aria-busy="true" aria-label="Carregant la moció">
      <Skeleton className="h-[20px] w-[160px]" />
      <div className="rounded-card border border-border bg-surface shadow-card p-16 space-y-10">
        <Skeleton className="h-[18px] w-[200px] rounded-pill" />
        <Skeleton className="h-[26px] w-2/3" />
        <Skeleton className="h-[32px] w-1/2" />
        <Skeleton className="h-[24px] w-full" />
      </div>
      <Skeleton className="h-[40px] w-full max-w-[640px]" />
      <div className="grid gap-16 lg:grid-cols-2">
        <Skeleton className="h-[320px] w-full rounded-card" />
        <Skeleton className="h-[320px] w-full rounded-card" />
      </div>
    </div>
  );
}
