"use client";

/**
 * Espai de treball d'un projecte de preparació del ple: capçalera, progrés de
 * la generació de l'informe (consulta cada 3 s) i tres pestanyes: Materials,
 * Informe i Xat (a escriptori, el xat també s'obre en un panell lateral).
 * La pestanya activa i la versió de l'informe es desen a l'URL.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Check, FileSearch, FolderOpen, Loader2, MessageSquareText, RotateCcw, Sparkles } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState } from "@/components/municipi/tauler/ui";
import { Calaix } from "@/components/municipi/plens/ia/Calaix";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import type { PreparacioDetall } from "@/lib/municipi-preparacio-api";
import {
  PreparacioApiError,
  errorText,
  prepKey,
  useEstatInforme,
  useGeneraInforme,
  usePreparacio,
} from "./usePreparacio";
import { Capcalera } from "./Capcalera";
import { Materials } from "./Materials";
import { InformeVista } from "./informe/InformeVista";
import { XatPreparacio } from "./XatPreparacio";
import { MocionsPle } from "@/components/municipi/mocions/MocionsPle";
import { RefsProvider, Segmentat, tempsRelatiu, useConstrueixRefs } from "./ui";

type Vista = "materials" | "informe" | "xat";

export function PreparacioApp({ id }: { id: string }) {
  const { slug, basePath, apiBase, can } = useMunicipi();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const qc = useQueryClient();
  const potEditar = can("preparacio", "EDIT");

  const versioId = params.get("versio");
  const q = usePreparacio(id, versioId);
  const p = q.data;
  const refs = useConstrueixRefs(p, basePath, apiBase);

  const demanada = params.get("vista") as Vista | null;
  const vista: Vista = demanada && ["materials", "informe", "xat"].includes(demanada) ? demanada : p?.informe ? "informe" : "materials";
  const [xatObert, setXatObert] = useState(false);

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

  // ── Generació de l'informe ──
  const genera = useGeneraInforme(id);
  const enCursDetall = p?.informeEstat === "PROCESSANT" || p?.informeEstat === "PENDENT";
  const estat = useEstatInforme(id, !!p && (enCursDetall || genera.isSuccess));
  const estatActual = estat.data?.estat ?? p?.informeEstat ?? null;
  const enCurs = estatActual === "PROCESSANT" || estatActual === "PENDENT";
  const fase = estat.data?.fase ?? p?.informeFase ?? null;
  const errorInforme = estatActual === "ERROR" ? estat.data?.error ?? p?.informeError ?? "Error desconegut" : null;

  const anterior = useRef(estatActual);
  useEffect(() => {
    const abans = anterior.current;
    anterior.current = estatActual;
    if ((abans === "PROCESSANT" || abans === "PENDENT") && (estatActual === "COMPLETAT" || estatActual === "ERROR")) {
      void qc.invalidateQueries({ queryKey: prepKey(slug, "detall", id) });
      void qc.invalidateQueries({ queryKey: prepKey(slug, "llista") });
      if (estatActual === "COMPLETAT") {
        toast.success("L'informe de preparació és llest", { action: { label: "Obre'l", onClick: () => canviaParam("vista", "informe") } });
        if (versioId) canviaParam("versio", null);
      } else {
        toast.error("No s'ha pogut generar l'informe");
      }
    }
  }, [estatActual, qc, slug, id, toast, canviaParam, versioId]);

  const llancaGeneracio = () =>
    genera.mutate(undefined, {
      onSuccess: () => toast.success("Generació iniciada: pots continuar treballant"),
      onError: (e) => toast.error(errorText(e)),
    });

  // ── Estats de càrrega ──
  if (q.isLoading) return <Esquelet />;
  if (q.isError || !p || !refs) {
    const noTrobat = q.error instanceof PreparacioApiError && q.error.status === 404;
    return (
      <div className="max-w-3xl">
        <div className="rounded-card border border-border bg-surface shadow-card">
          <EmptyState
            icon={noTrobat ? <FileSearch size={20} /> : <AlertCircle size={20} />}
            title={noTrobat ? "No s'ha trobat el projecte" : "No s'ha pogut carregar el projecte"}
            text={noTrobat ? "Potser s'ha eliminat o l'enllaç no és correcte." : errorText(q.error)}
            action={
              <div className="flex flex-wrap justify-center gap-8">
                <Link href={`${basePath}/preparacio`} className="inline-flex items-center h-[34px] px-14 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary hover:bg-slate-50">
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
      </div>
    );
  }

  const nMaterials = p.documents.length + p.decrets.length + p.acords.length + (p.ordreDia?.trim() ? 1 : 0);

  return (
    <RefsProvider value={refs}>
      <div className="max-w-6xl space-y-16">
        <Capcalera
          p={p}
          potEditar={potEditar}
          versioId={versioId}
          onVersio={(v) => canviaParam("versio", v)}
          enCurs={enCurs}
          onGenera={llancaGeneracio}
          generantPeticio={genera.isPending}
          onObreXat={() => setXatObert(true)}
        />

        <EstatGeneracio enCurs={enCurs} fase={fase} error={errorInforme} p={p} potEditar={potEditar} onReintenta={llancaGeneracio} reintentant={genera.isPending} />

        <MocionsPle preparacioId={p.id} potEditar={potEditar} />

        <Segmentat<Vista>
          label="Seccions del projecte"
          valor={vista}
          onChange={(v) => canviaParam("vista", v)}
          opcions={[
            { id: "materials", label: "Materials", icon: FolderOpen, n: nMaterials || undefined },
            { id: "informe", label: "Informe", icon: Sparkles, punt: enCurs },
            { id: "xat", label: "Xat", icon: MessageSquareText },
          ]}
        />

        <div role="tabpanel" aria-label={vista === "materials" ? "Materials" : vista === "informe" ? "Informe" : "Xat"}>
          {vista === "materials" && <Materials p={p} potEditar={potEditar} />}
          {vista === "informe" && <InformeVista p={p} potEditar={potEditar} generant={enCurs} onGenera={llancaGeneracio} />}
          {vista === "xat" && <XatPreparacio p={p} potEditar={potEditar} />}
        </div>
      </div>

      {vista !== "xat" && (
        <Calaix open={xatObert} onClose={() => setXatObert(false)} titol="Xat amb la IA" amplada={520}>
          <XatPreparacio p={p} potEditar={potEditar} enCalaix />
        </Calaix>
      )}
    </RefsProvider>
  );
}

// ─── Progrés de la generació ─────────────────────────────────────────────────

const PASSOS = [
  { clau: "dossier", label: "Preparant el dossier" },
  { clau: "analisi", label: "Analitzant amb la IA" },
  { clau: "desa", label: "Validant i desant" },
] as const;

function pasDeFase(fase: string | null): number {
  if (!fase) return 0;
  if (/^analitzant/i.test(fase)) return 1;
  if (/corregint|validant|desant/i.test(fase)) return 2;
  return 0;
}

function EstatGeneracio({
  enCurs,
  fase,
  error,
  p,
  potEditar,
  onReintenta,
  reintentant,
}: {
  enCurs: boolean;
  fase: string | null;
  error: string | null;
  p: PreparacioDetall;
  potEditar: boolean;
  onReintenta: () => void;
  reintentant: boolean;
}) {
  // Temps des que aquesta pàgina ha vist començar la generació
  const inici = useRef<number | null>(null);
  const [ara, setAra] = useState(() => Date.now());
  useEffect(() => {
    if (!enCurs) {
      inici.current = null;
      return;
    }
    if (inici.current == null) inici.current = Date.now();
    const t = window.setInterval(() => setAra(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [enCurs]);

  if (error && !enCurs) {
    return (
      <div role="alert" className="rounded-card border border-red-200 bg-red-50 px-14 py-12 flex flex-col sm:flex-row sm:items-center gap-10">
        <AlertCircle size={16} className="text-red-700 shrink-0" aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-red-800">No s&apos;ha pogut generar l&apos;informe</p>
          <p className="text-[12px] text-red-800 break-words">{error}</p>
          {p.versions.length > 0 && <p className="text-[11px] text-red-700 mt-2">Es continua mostrant la darrera versió vàlida.</p>}
        </div>
        {potEditar && p.model && (
          <ActionButton variant="secondary" onClick={onReintenta} loading={reintentant}>
            <RotateCcw size={13} aria-hidden /> Torna-ho a provar
          </ActionButton>
        )}
      </div>
    );
  }
  if (!enCurs) return null;

  const pas = pasDeFase(fase);
  const segons = inici.current ? Math.max(0, Math.round((ara - inici.current) / 1000)) : 0;
  const temps = segons < 60 ? `${segons} s` : `${Math.floor(segons / 60)} min ${String(segons % 60).padStart(2, "0")} s`;

  return (
    <section aria-label="Generació de l'informe" className="rounded-card border border-indigo-200 bg-indigo-50/70 px-14 py-12">
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
        <Loader2 size={15} className="text-indigo-700 animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
        <p className="text-[13px] font-semibold text-indigo-900 flex-1 min-w-[200px]" aria-live="polite">
          Generant l&apos;informe · pas {pas + 1} de {PASSOS.length}: {fase ?? PASSOS[pas].label}
        </p>
        <span className="text-[12px] text-indigo-800 tabular-nums" title="Temps transcorregut des que has obert la pàgina o has llançat la generació">
          {temps}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Progrés de la generació de l'informe"
        aria-valuemin={1}
        aria-valuemax={PASSOS.length}
        aria-valuenow={pas + 1}
        aria-valuetext={`Pas ${pas + 1} de ${PASSOS.length}: ${fase ?? PASSOS[pas].label}`}
        className="mt-10 grid grid-cols-3 gap-4"
      >
        {PASSOS.map((s, i) => (
          <div key={s.clau} className="min-w-0">
            <div className="h-[6px] rounded-full bg-indigo-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all motion-reduce:transition-none ${
                  i < pas ? "w-full bg-indigo-600" : i === pas ? "w-1/2 bg-indigo-500 animate-pulse motion-reduce:animate-none" : "w-0"
                }`}
              />
            </div>
            <p className={`mt-4 text-[11px] truncate flex items-center gap-3 ${i <= pas ? "text-indigo-900 font-semibold" : "text-indigo-700/70"}`}>
              {i < pas && <Check size={11} aria-hidden />}
              {s.label}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-8 text-[11px] text-indigo-800">
        Pot trigar diversos minuts segons la quantitat de material. Pots continuar treballant o tancar la pàgina: l&apos;informe es desarà igualment
        {p.darrerInformeAt ? ` (darrer informe ${tempsRelatiu(p.darrerInformeAt)})` : ""}.
      </p>
    </section>
  );
}

function Esquelet() {
  return (
    <div className="max-w-6xl space-y-16" aria-busy="true" aria-label="Carregant el projecte">
      <Skeleton className="h-[20px] w-[180px]" />
      <div className="rounded-card border border-border bg-surface shadow-card p-16 space-y-10">
        <Skeleton className="h-[26px] w-2/3" />
        <div className="flex gap-10">
          <Skeleton className="h-[32px] w-[150px]" />
          <Skeleton className="h-[32px] w-[150px]" />
        </div>
      </div>
      <Skeleton className="h-[40px] w-[300px]" />
      <div className="grid gap-16 lg:grid-cols-2">
        <Skeleton className="h-[240px] w-full rounded-card" />
        <Skeleton className="h-[240px] w-full rounded-card" />
      </div>
    </div>
  );
}
