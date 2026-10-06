"use client";

/**
 * Visor connectat a l'API: GET {apiBase}/sessions/{id}/visor (PleVisorDTO).
 * Cobreix carregant (esquelet), error (amb «Torna-ho a provar») i sessió
 * sense cap dada de vídeo ni d'ordre del dia.
 */

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PleVisorDTO } from "@/lib/parlament-ple-visor-contracte";
import { ErrorState } from "../ui";
import { VizEmptyState } from "../ui/viz";
import { dtoAVisor } from "./adaptador";
import { PleVisor, PleVisorSkeleton } from "./PleVisor";

async function getVisor(url: string): Promise<PleVisorDTO> {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
  return r.json();
}

export function usePleVisor(apiBase: string, sessioId: string, enabled = true) {
  return useQuery({
    queryKey: ["parlament-ple-visor", apiBase, sessioId],
    enabled,
    staleTime: 60_000,
    queryFn: () => getVisor(`${apiBase}/sessions/${encodeURIComponent(sessioId)}/visor`),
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
  const q = usePleVisor(apiBase, sessioId);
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
  return <PleVisor ple={ple} cambra={cambra} className={className} />;
}
