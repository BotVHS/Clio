"use client";

/**
 * Dades de la transcripció d'una reunió i les seves mutacions:
 *  - GET  {api}/reunions/{id}/transcripcio
 *  - PATCH (correccions, assignació de veus i de segments) amb bloqueig optimista
 *    (`versio`): un 409 CONFLICT recarrega la transcripció.
 *  - POST {api}/reunions/{id}/participants (persona nova) i PUT /grups (blocs).
 *
 * El visor i la pestanya «Parlants i blocs» comparteixen la mateixa clau de
 * consulta: el que es fa en una vista es veu a l'altra sense tornar a carregar.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { plensFetch, PlensApiError } from "@/components/municipi/plens/usePlens";
import type { Correccio } from "@/lib/municipi-plens-ia";
import type { Bandol, GrupParlants, ParticipantInput, ParticipantReunio, TranscripcioReunio } from "@/lib/municipi-reunions";

export { PlensApiError as ReunionsApiError };

export function transcripcioReunioKey(slug: string, reunioId: string) {
  return ["municipi-reunio-transcripcio", slug, reunioId] as const;
}

export function useReunioApi(reunioId: string) {
  const { apiBase } = useMunicipi();
  return `${apiBase}/reunions/${encodeURIComponent(reunioId)}`;
}

export function useTranscripcioReunio(reunioId: string, enabled = true) {
  const { slug } = useMunicipi();
  const api = useReunioApi(reunioId);
  return useQuery({
    queryKey: transcripcioReunioKey(slug, reunioId),
    queryFn: () => plensFetch<TranscripcioReunio>(`${api}/transcripcio`),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export interface PatchTranscripcio {
  correccions?: Correccio[];
  /** SPEAKER_xx → participantId (null = treu l'assignació) */
  parlants?: Record<string, string | null>;
  /** índex de segment → participantId ("" = no identificat) */
  segments?: Record<string, string>;
  motiu?: string;
}

/** Aplica el canvi a la còpia local abans que respongui el servidor (només el que és segur de calcular al client). */
function aplicaOptimista(d: TranscripcioReunio, p: PatchTranscripcio): TranscripcioReunio {
  let out = d;
  if (p.parlants) {
    const pp = { ...out.parlantsParticipants };
    for (const [sp, v] of Object.entries(p.parlants)) {
      if (v) pp[sp] = v;
      else delete pp[sp];
    }
    out = { ...out, parlantsParticipants: pp };
  }
  if (p.segments) out = { ...out, segmentsParticipants: { ...out.segmentsParticipants, ...p.segments } };
  const textos = (p.correccions ?? []).filter((c): c is Extract<Correccio, { tipus: "TEXT" }> => c.tipus === "TEXT");
  if (textos.length && out.transcripcio) {
    const segs = out.transcripcio.segments.slice();
    for (const c of textos) if (segs[c.segment]) segs[c.segment] = { ...segs[c.segment], text: c.textNou };
    out = { ...out, transcripcio: { ...out.transcripcio, segments: segs } };
  }
  return out;
}

export function useTranscripcioMutacions(reunioId: string) {
  const { slug } = useMunicipi();
  const api = useReunioApi(reunioId);
  const qc = useQueryClient();
  const key = transcripcioReunioKey(slug, reunioId);

  const patch = useMutation({
    mutationFn: async (p: PatchTranscripcio) => {
      const actual = qc.getQueryData<TranscripcioReunio>(key);
      if (!actual) throw new PlensApiError("La transcripció encara no s'ha carregat", 400);
      return plensFetch<{ ok: boolean; versio: number }>(`${api}/transcripcio`, {
        method: "PATCH",
        body: JSON.stringify({ versio: actual.versio, ...p }),
      });
    },
    onMutate: async (p) => {
      await qc.cancelQueries({ queryKey: key });
      const abans = qc.getQueryData<TranscripcioReunio>(key);
      if (abans) qc.setQueryData<TranscripcioReunio>(key, aplicaOptimista(abans, p));
      return { abans };
    },
    onError: (e, _p, ctx) => {
      if (ctx?.abans) qc.setQueryData(key, ctx.abans);
      // Algú altre l'ha canviada: es recarrega la versió bona
      if (e instanceof PlensApiError && (e.status === 409 || e.code === "CONFLICT")) qc.invalidateQueries({ queryKey: key });
    },
    onSuccess: (r) => {
      qc.setQueryData<TranscripcioReunio>(key, (d) => (d ? { ...d, versio: r.versio } : d));
    },
    // Les estadístiques i els torns resultants (substitucions...) els recalcula el servidor
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  const creaParticipant = useMutation({
    mutationFn: (input: ParticipantInput) => plensFetch<ParticipantReunio>(`${api}/participants`, { method: "POST", body: JSON.stringify(input) }),
  });

  const desaGrups = useMutation({
    mutationFn: (body: {
      grups: Array<{ id?: string; clau?: string; nom: string; color?: string; bandol?: Bandol | null }>;
      assignacio: Record<string, string | null>;
    }) => plensFetch<{ grups: GrupParlants[] }>(`${api}/grups`, { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  const actualitzaParticipant = useMutation({
    mutationFn: ({ id, ...body }: Partial<ParticipantInput> & { id: string }) =>
      plensFetch<ParticipantReunio>(`${api}/participants/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
  });

  const accio = useMutation({
    mutationFn: (a: "cancellar" | "reintentar") => plensFetch<{ ok: boolean }>(`${api}/transcripcio/accions`, { method: "POST", body: JSON.stringify({ accio: a }) }),
  });

  return { patch, creaParticipant, desaGrups, actualitzaParticipant, accio };
}

/** Missatge llegible d'un error de desament (amb el cas del conflicte de versions). */
export function missatgeError(e: unknown, perDefecte = "No s'ha pogut desar"): string {
  if (e instanceof PlensApiError) {
    if (e.status === 409 || e.code === "CONFLICT") return "Algú altre ha canviat la transcripció mentrestant. S'ha recarregat: torna-ho a provar.";
    if (e.status === 403) return "El teu rol no permet editar aquesta reunió.";
  }
  return e instanceof Error && e.message ? `${perDefecte}: ${e.message}` : perDefecte;
}
