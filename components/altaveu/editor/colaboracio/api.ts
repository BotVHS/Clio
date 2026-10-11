"use client";

/**
 * P7 · Col·laboració: dades del client (react-query) per als comentaris (G1),
 * l'aprovació (G2), la configuració de l'àmbit i els candidats a mencions.
 * Fora de l'API real (mode «mock» de l'editor) no es fa cap petició.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { altaveuFetch } from "../../useAltaveu";
import type { AccioAprovacio, AprovacioResum, ComentariInput, ComentariResum, ConfiguracioAltaveu } from "@/lib/altaveu/api-v3";

const enc = encodeURIComponent;

export const clausP7 = {
  comentaris: (id: string) => ["altaveu", "p7", "comentaris", id] as const,
  aprovacio: (id: string) => ["altaveu", "p7", "aprovacio", id] as const,
  configuracio: (espai: string) => ["altaveu", "p7", "configuracio", espai] as const,
  mencions: (id: string, q: string, aprovadors: boolean) => ["altaveu", "p7", "mencions", id, q, aprovadors] as const,
};

export function useComentaris(projecteId: string, enabled: boolean) {
  return useQuery({
    queryKey: clausP7.comentaris(projecteId),
    queryFn: () => altaveuFetch<{ comentaris: ComentariResum[] }>(`/api/altaveu/projectes/${enc(projecteId)}/comentaris`).then((d) => d.comentaris),
    enabled,
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
}

export function useComentarisMutacions(projecteId: string) {
  const qc = useQueryClient();
  const refresca = () => qc.invalidateQueries({ queryKey: clausP7.comentaris(projecteId) });
  const base = `/api/altaveu/projectes/${enc(projecteId)}/comentaris`;
  return {
    crea: useMutation({
      mutationFn: (input: ComentariInput) => altaveuFetch<{ comentari: ComentariResum }>(base, { method: "POST", body: JSON.stringify(input) }),
      onSuccess: refresca,
    }),
    actualitza: useMutation({
      mutationFn: ({ id, ...input }: { id: string; text?: string; resolt?: boolean }) => altaveuFetch<{ comentari: ComentariResum }>(`${base}/${enc(id)}`, { method: "PATCH", body: JSON.stringify(input) }),
      onSuccess: refresca,
    }),
    elimina: useMutation({
      mutationFn: (id: string) => altaveuFetch<void>(`${base}/${enc(id)}`, { method: "DELETE" }),
      onSuccess: refresca,
    }),
  };
}

export function useCandidatsMencio(projecteId: string, q: string, enabled: boolean, aprovadors = false) {
  return useQuery({
    queryKey: clausP7.mencions(projecteId, q, aprovadors),
    queryFn: () => altaveuFetch<{ usuaris: Array<{ id: string; name: string }> }>(`/api/altaveu/projectes/${enc(projecteId)}/comentaris/mencions?q=${enc(q)}${aprovadors ? "&aprovadors=1" : ""}`).then((d) => d.usuaris),
    enabled,
    staleTime: 60_000,
  });
}

export function useAprovacio(projecteId: string, enabled: boolean) {
  return useQuery({
    queryKey: clausP7.aprovacio(projecteId),
    queryFn: () => altaveuFetch<AprovacioResum>(`/api/altaveu/projectes/${enc(projecteId)}/aprovacio`),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useAccioAprovacio(projecteId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { accio: AccioAprovacio; comentari?: string; revisio: number; revisors?: string[] }) =>
      altaveuFetch<AprovacioResum>(`/api/altaveu/projectes/${enc(projecteId)}/aprovacio`, { method: "POST", body: JSON.stringify(input) }),
    onSuccess: (d) => {
      qc.setQueryData(clausP7.aprovacio(projecteId), d);
      void qc.invalidateQueries({ queryKey: clausP7.comentaris(projecteId) });
    },
  });
}

export type ConfiguracioEditable = ConfiguracioAltaveu & { editable: boolean };

export function useConfiguracio(espaiSlug: string | null, enabled: boolean) {
  return useQuery({
    queryKey: clausP7.configuracio(espaiSlug ?? ""),
    queryFn: () => altaveuFetch<ConfiguracioEditable>(`/api/altaveu/configuracio${espaiSlug ? `?espai=${enc(espaiSlug)}` : ""}`),
    enabled,
    staleTime: 60_000,
  });
}

export function useDesaConfiguracio(espaiSlug: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (exigirAprovacio: boolean) => altaveuFetch<ConfiguracioEditable>("/api/altaveu/configuracio", { method: "PUT", body: JSON.stringify({ espai: espaiSlug, exigirAprovacio }) }),
    onSuccess: (d) => {
      qc.setQueryData(clausP7.configuracio(espaiSlug ?? ""), d);
      void qc.invalidateQueries({ queryKey: ["altaveu", "p7", "aprovacio"] });
    },
  });
}
