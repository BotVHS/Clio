"use client";

/**
 * «Conclusions del ple»: un cop celebrat el ple, l'equip hi adjunta el material
 * (acta, transcripció, votacions, ple de Clio, notes...) i una IA (la de l'app o
 * una d'externa via MCP) el compara amb la preparació.
 *
 * Dues pestanyes: «Conclusions» (l'informe) i «Material del ple» (adjunts,
 * generació i instruccions MCP). La pestanya i la versió es desen a l'URL.
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ClipboardCheck, FileSearch, FolderOpen, RotateCcw } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState } from "@/components/municipi/tauler/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { RefsProvider, Segmentat, type Refs } from "@/components/municipi/preparacio/ui";
import type { DocumentPreparacio } from "@/lib/municipi-preparacio-api";
import type { ConclusionsDetall } from "@/lib/municipi-conclusions-api";
import { PreparacioApiError, errorText, esEnCurs, useConclusions, useGeneraConclusions } from "./useConclusions";
import { CapcaleraConclusions } from "./CapcaleraConclusions";
import { ProgresGeneracio } from "./ProgresGeneracio";
import { MaterialPle } from "./MaterialPle";
import { ConclusionsVista } from "./informe/ConclusionsVista";

type Vista = "conclusions" | "material";

export function ConclusionsApp({ id }: { id: string }) {
  const { basePath, apiBase, can } = useMunicipi();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const potEditarRol = can("preparacio", "EDIT");

  const versioId = params.get("versio");
  const q = useConclusions(id, versioId);
  const d = q.data;
  const potEditar = potEditarRol && (d?.potEditar ?? true);
  const refs = useRefsConclusions(d, basePath, apiBase);

  const demanada = params.get("vista") as Vista | null;
  const vista: Vista = demanada === "conclusions" || demanada === "material" ? demanada : d?.conclusions ? "conclusions" : "material";

  const canviaParam = useCallback(
    (clau: string, valor: string | null) => {
      const sp = new URLSearchParams(params.toString());
      if (valor) sp.set(clau, valor);
      else sp.delete(clau);
      const qs = sp.toString();
      router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
    },
    [params, pathname, router]
  );

  // ── Generació ──
  const genera = useGeneraConclusions(id);
  const enCurs = esEnCurs(d?.estat);
  const errorGen = d?.estat === "ERROR" ? d.error ?? "Error desconegut" : null;

  const anterior = useRef(d?.estat ?? null);
  useEffect(() => {
    const abans = anterior.current;
    const ara = d?.estat ?? null;
    anterior.current = ara;
    if (esEnCurs(abans) && (ara === "COMPLETAT" || ara === "ERROR")) {
      if (ara === "COMPLETAT") {
        toast.success("Les conclusions del ple són llestes", { action: { label: "Obre-les", onClick: () => canviaParam("vista", "conclusions") } });
        if (versioId) canviaParam("versio", null);
      } else {
        toast.error("No s'han pogut generar les conclusions");
      }
    }
  }, [d?.estat, toast, canviaParam, versioId]);

  const llancaGeneracio = () =>
    genera.mutate(undefined, {
      onSuccess: () => toast.success("Generació iniciada: pots continuar treballant"),
      onError: (e) => toast.error(errorText(e)),
    });

  // ── Estats de càrrega ──
  if (q.isLoading) return <Esquelet />;
  if (q.isError || !d || !refs) {
    const noTrobat = q.error instanceof PreparacioApiError && q.error.status === 404;
    return (
      <div className="max-w-3xl">
        <div className="rounded-card border border-border bg-surface shadow-card">
          <EmptyState
            icon={noTrobat ? <FileSearch size={20} /> : <AlertCircle size={20} />}
            title={noTrobat ? "No s'ha trobat el projecte" : "No s'han pogut carregar les conclusions"}
            text={noTrobat ? "Potser s'ha eliminat o l'enllaç no és correcte." : errorText(q.error)}
            action={
              <div className="flex flex-wrap justify-center gap-8">
                <Link
                  href={`${basePath}/preparacio${noTrobat ? "" : `/${encodeURIComponent(id)}`}`}
                  className="inline-flex items-center h-[34px] px-14 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                  {noTrobat ? "Torna a la llista" : "Torna a la preparació"}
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
      </div>
    );
  }

  const nMaterial = d.documents.length + (d.ple ? 1 : 0) + (d.notes?.trim() ? 1 : 0);

  return (
    <RefsProvider value={refs}>
      <div className="max-w-6xl space-y-16">
        <CapcaleraConclusions
          d={d}
          potEditar={potEditar}
          versioId={versioId}
          onVersio={(v) => canviaParam("versio", v)}
          enCurs={enCurs}
          onGenera={llancaGeneracio}
          generantPeticio={genera.isPending}
          nMaterial={nMaterial}
        />

        <ProgresGeneracio
          enCurs={enCurs}
          fase={d.fase}
          error={errorGen}
          teVersions={d.versions.length > 0}
          potReintentar={potEditar && !!d.model}
          onReintenta={llancaGeneracio}
          reintentant={genera.isPending}
        />

        <Segmentat<Vista>
          label="Seccions de les conclusions"
          valor={vista}
          onChange={(v) => canviaParam("vista", v)}
          opcions={[
            { id: "conclusions", label: "Conclusions", icon: ClipboardCheck, punt: enCurs },
            { id: "material", label: "Material del ple", icon: FolderOpen, n: nMaterial || undefined },
          ]}
        />

        <div role="tabpanel" aria-label={vista === "conclusions" ? "Conclusions" : "Material del ple"}>
          {vista === "material" && (
            <MaterialPle d={d} potEditar={potEditar} enCurs={enCurs} onGenera={llancaGeneracio} generantPeticio={genera.isPending} onVeure={() => canviaParam("vista", "conclusions")} />
          )}
          {vista === "conclusions" && (
            <ConclusionsVista d={d} potEditar={potEditar} generant={enCurs} onGenera={llancaGeneracio} onMaterial={() => canviaParam("vista", "material")} nMaterial={nMaterial} />
          )}
        </div>
      </div>
    </RefsProvider>
  );
}

/**
 * Referències per resoldre les fonts de l'informe (grups, regidors, plens...).
 * Els documents de conclusions es mostren pel nom però sense enllaç: es descarreguen
 * des de la pestanya «Material del ple».
 */
function useRefsConclusions(d: ConclusionsDetall | undefined, basePath: string, apiBase: string): Refs | null {
  return useMemo(
    () =>
      d
        ? {
            basePath,
            apiBase,
            prepId: d.preparacioId,
            grups: new Map(d.grups.map((g) => [g.id, g])),
            regidors: new Map(d.regidors.map((r) => [r.id, r])),
            decrets: new Map(),
            acords: new Map(),
            documents: new Map(
              d.documents.map((doc) => [
                doc.id,
                { ...doc, tipus: "ALTRE", grupId: null, teFitxer: false } as unknown as DocumentPreparacio,
              ])
            ),
            compromisos: new Map(),
          }
        : null,
    [d, basePath, apiBase]
  );
}

function Esquelet() {
  return (
    <div className="max-w-6xl space-y-16" aria-busy="true" aria-label="Carregant les conclusions">
      <Skeleton className="h-[20px] w-[200px]" />
      <div className="rounded-card border border-border bg-surface shadow-card p-16 space-y-10">
        <Skeleton className="h-[14px] w-[120px]" />
        <Skeleton className="h-[26px] w-2/3" />
        <div className="flex gap-10">
          <Skeleton className="h-[32px] w-[150px]" />
          <Skeleton className="h-[32px] w-[110px]" />
        </div>
      </div>
      <Skeleton className="h-[40px] w-[280px]" />
      <div className="grid gap-12 grid-cols-2 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-[84px] w-full rounded-card" />
        ))}
      </div>
      <Skeleton className="h-[260px] w-full rounded-card" />
    </div>
  );
}
