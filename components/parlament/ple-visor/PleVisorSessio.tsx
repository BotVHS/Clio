"use client";

/**
 * Visor connectat a l'API: GET {apiBase}/sessions/{id}/visor (PleVisorDTO).
 * Cobreix carregant (esquelet), error (amb «Torna-ho a provar») i sessió
 * sense cap dada de vídeo ni d'ordre del dia. La transcripció pròpia (WhisperX /
 * Qwen) és la principal; «Mostra la transcripció oficial» (?oficial=1) mostra
 * la del Parlament (Canal + DSPC), aparcada.
 */

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PleVisorDTO } from "@/lib/parlament-ple-visor-contracte";
import { ErrorState, OficialToggle, TranscripcioOrigen } from "../ui";
import { VizEmptyState } from "../ui/viz";
import { dtoAVisor } from "./adaptador";
import { useParlament } from "../ParlamentContext";
import { PleVisor, PleVisorSkeleton } from "./PleVisor";

async function getVisor(url: string): Promise<PleVisorDTO> {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
  return r.json();
}

export function usePleVisor(apiBase: string, sessioId: string, enabled = true, oficial = false) {
  return useQuery({
    queryKey: ["parlament-ple-visor", apiBase, sessioId, oficial ? "oficial" : "propia"],
    enabled,
    staleTime: 60_000,
    queryFn: () => getVisor(`${apiBase}/sessions/${encodeURIComponent(sessioId)}/visor${oficial ? "?oficial=1" : ""}`),
  });
}

export function PleVisorSessio({
  apiBase,
  sessioId,
  titol,
  cambra,
  hrefTram,
  className = "",
}: {
  apiBase: string;
  sessioId: string;
  titol?: string;
  /** Membres i majoria de la cambra per a la barra de vots (Ple: 135 / 68) */
  cambra?: { total: number; majoria?: number };
  /** Fitxa d'una iniciativa del radar («250-00700/15» → URL) per enllaçar els punts */
  hrefTram?: (numTram: string) => string;
  className?: string;
}) {
  const [oficial, setOficial] = useState(false);
  const { can, pot } = useParlament();
  const q = usePleVisor(apiBase, sessioId, true, oficial);
  // Corregir oradors: només a la transcripció pròpia, amb permís d'anotar o de gestionar la transcripció amb IA
  const correccioOradors = !oficial && (can("plens", "EDIT") || can("comissions", "EDIT") || pot("configuracio.transcripcio_ia")) ? { apiBase, sessioId } : undefined;
  const ple = useMemo(() => (q.data ? dtoAVisor(q.data, titol, hrefTram) : null), [q.data, titol, hrefTram]);
  if (q.isLoading) return <PleVisorSkeleton />;
  if (q.isError) return <ErrorState title="No s'ha pogut carregar el visor de la sessió" message={(q.error as Error)?.message} onRetry={() => void q.refetch()} className={className} />;
  if (!ple) return null;
  if (ple.fonts.length === 0 && ple.segments.length === 0 && ple.punts.length === 0) {
    return (
      <VizEmptyState
        cas="video"
        title="Encara no hi ha vídeo ni intervencions"
        text="El vídeo del Canal Parlament i la transcripció s'hi afegeixen quan es publiquen, normalment unes hores després de la sessió."
        className={className}
      />
    );
  }
  const toggle = q.data?.iaDisponible && q.data.oficialDisponible;
  if (!toggle) return <PleVisor ple={ple} cambra={cambra} correccioOradors={correccioOradors} className={className} />;
  const corregida = !!q.data?.fonts.some((f) => f.tornsFont === "WHISPERX_QWEN") || !!q.data?.transcripcioIa?.some((t) => (t.revisioVersio ?? 0) > 0);
  const model = q.data?.transcripcioIa?.find((t) => t.model)?.model ?? null;
  return (
    <div className={`space-y-8 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-12 gap-y-8 rounded-card border border-border bg-surface shadow-card px-12 py-8 min-w-0">
        <TranscripcioOrigen font={oficial ? "oficial" : "propia"} estat={oficial ? undefined : corregida ? "corregida" : "crua"} model={model} />
        <OficialToggle value={oficial} onChange={setOficial} disponible={!!q.data?.oficialDisponible} compact className="ml-auto" />
      </div>
      <PleVisor ple={ple} cambra={cambra} correccioOradors={correccioOradors} />
    </div>
  );
}
