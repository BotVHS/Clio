"use client";

/**
 * Preparador de mocions — consultes i mutacions (react-query).
 * Contracte: lib/municipi-mocions-api.ts. Permís `preparacio`.
 *
 * Les operacions d'IA van en segon pla: després del POST /ia, el detall es
 * consulta cada 3 s mentre `iaEstat === "PROCESSANT"`.
 */

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { PreparacioApiError, prepFetch } from "@/components/municipi/preparacio/usePreparacio";
import { conKey, qs } from "@/components/municipi/coneixement/useConeixement";
import {
  CONFIG_MOCIONS_DEFECTE,
  type AdjuntMocio,
  type ConfigMocions,
  type MocioCrear,
  type MocioDetall,
  type MocioLlista,
  type MocioPatch,
  type OperacioIA,
  type SuggerimentsContext,
} from "@/lib/municipi-mocions-api";

export function mocKey(slug: string, ...rest: unknown[]) {
  return ["municipi-mocions", slug, ...rest] as const;
}

const url = (apiBase: string, id: string, sub = "") => `${apiBase}/mocions/${encodeURIComponent(id)}${sub}`;

// ─── Llista i configuració ───────────────────────────────────────────────────

export function useMocions(f: { preparacioId?: string | null; estat?: string | null } = {}, enabled = true) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: mocKey(slug, "llista", f.preparacioId ?? null, f.estat ?? null),
    queryFn: () => prepFetch<{ items: MocioLlista[]; config: ConfigMocions }>(`${apiBase}/mocions${qs({ preparacioId: f.preparacioId, estat: f.estat })}`),
    refetchInterval: (q) => (q.state.data?.items.some((m) => m.iaEstat === "PROCESSANT") ? 5_000 : false),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    enabled,
  });
}

export function useConfigMocions() {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: mocKey(slug, "config"),
    queryFn: async () => ({ ...CONFIG_MOCIONS_DEFECTE, ...(await prepFetch<Partial<ConfigMocions>>(`${apiBase}/mocions/config`)) }),
    staleTime: 60_000,
  });
}

export function useDesaConfigMocions() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (c: Partial<ConfigMocions>) => prepFetch<ConfigMocions>(`${apiBase}/mocions/config`, { method: "PUT", body: JSON.stringify(c) }),
    onSuccess: (c) => {
      qc.setQueryData(mocKey(slug, "config"), c);
      void qc.invalidateQueries({ queryKey: mocKey(slug, "llista") });
    },
  });
}

// ─── Detall ──────────────────────────────────────────────────────────────────

export function useMocio(id: string) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: mocKey(slug, "detall", id),
    queryFn: () => prepFetch<MocioDetall>(url(apiBase, id)),
    refetchInterval: (q) => (q.state.data?.iaEstat === "PROCESSANT" ? 3_000 : false),
    refetchIntervalInBackground: true,
    staleTime: 5_000,
    retry: (n, e) => !(e instanceof PreparacioApiError && (e.status === 404 || e.status === 403)) && n < 2,
  });
}

/** Desa el detall a la memòria cau i invalida les llistes */
export function useDesaMocio() {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return useCallback(
    (m: MocioDetall) => {
      qc.setQueryData(mocKey(slug, "detall", m.id), m);
      void qc.invalidateQueries({ queryKey: mocKey(slug, "llista") });
    },
    [qc, slug]
  );
}

export function useCreaMocio() {
  const { slug, apiBase } = useMunicipi();
  const desa = useDesaMocio();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: MocioCrear) => prepFetch<MocioDetall>(`${apiBase}/mocions`, { method: "POST", body: JSON.stringify(d) }),
    onSuccess: (m, d) => {
      desa(m);
      if (d.desDeMocioArxiuId) void qc.invalidateQueries({ queryKey: conKey(slug, "mocio", d.desDeMocioArxiuId) });
    },
  });
}

export function usePatchMocio(id: string) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const desa = useDesaMocio();
  return useMutation({
    mutationFn: (patch: MocioPatch) => prepFetch<MocioDetall>(url(apiBase, id), { method: "PATCH", body: JSON.stringify(patch) }),
    // Checklist optimista: el check canvia a l'acte
    onMutate: (patch) => {
      if (!patch.checklist) return;
      const { index, feta } = patch.checklist;
      qc.setQueryData<MocioDetall>(mocKey(slug, "detall", id), (prev) =>
        prev?.analisi ? { ...prev, analisi: { ...prev.analisi, checklist: prev.analisi.checklist.map((c, i) => (i === index ? { ...c, feta } : c)) } } : prev
      );
    },
    onSuccess: desa,
    onError: () => void qc.invalidateQueries({ queryKey: mocKey(slug, "detall", id) }),
  });
}

export function useEsborraMocio() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => prepFetch<{ ok: true }>(url(apiBase, id), { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: mocKey(slug, "detall", id) });
      void qc.invalidateQueries({ queryKey: mocKey(slug, "llista") });
    },
  });
}

export function useDuplicaMocio() {
  const { apiBase } = useMunicipi();
  const desa = useDesaMocio();
  return useMutation({
    mutationFn: (id: string) => prepFetch<MocioDetall>(url(apiBase, id, "/duplicar"), { method: "POST" }),
    onSuccess: desa,
  });
}

// ─── Adjunts ─────────────────────────────────────────────────────────────────

export function urlAdjunt(apiBase: string, id: string, adjuntId: string) {
  return url(apiBase, id, `/adjunts/${encodeURIComponent(adjuntId)}`);
}

function useActualitzaAdjunts(id: string) {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return useCallback(
    (fn: (a: AdjuntMocio[]) => AdjuntMocio[]) => {
      qc.setQueryData<MocioDetall>(mocKey(slug, "detall", id), (prev) => (prev ? { ...prev, adjunts: fn(prev.adjunts), nContext: prev.nContext } : prev));
      void qc.invalidateQueries({ queryKey: mocKey(slug, "detall", id) });
      void qc.invalidateQueries({ queryKey: mocKey(slug, "llista") });
    },
    [qc, slug, id]
  );
}

export function useAfegeixAdjunt(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaAdjunts(id);
  return useMutation({
    mutationFn: (d: { file: File; tipus: string } | { nom: string; text: string; tipus: string }) => {
      if ("file" in d) {
        const fd = new FormData();
        fd.set("file", d.file);
        fd.set("nom", d.file.name);
        fd.set("tipus", d.tipus);
        return prepFetch<AdjuntMocio>(url(apiBase, id, "/adjunts"), { method: "POST", body: fd });
      }
      return prepFetch<AdjuntMocio>(url(apiBase, id, "/adjunts"), { method: "POST", body: JSON.stringify(d) });
    },
    onSuccess: (a) => actualitza((l) => [...l, a]),
  });
}

export function useEsborraAdjunt(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaAdjunts(id);
  return useMutation({
    mutationFn: (adjuntId: string) => prepFetch<{ ok: true }>(urlAdjunt(apiBase, id, adjuntId), { method: "DELETE" }),
    onSuccess: (_r, adjuntId) => actualitza((l) => l.filter((a) => a.id !== adjuntId)),
  });
}

// ─── Context ─────────────────────────────────────────────────────────────────

export function useSuggeriments(id: string, enabled: boolean) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: mocKey(slug, "suggeriments", id),
    queryFn: () => prepFetch<SuggerimentsContext>(url(apiBase, id, "/suggeriments")),
    enabled,
    staleTime: 60_000,
  });
}

export function useDossier(id: string, enabled: boolean) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: mocKey(slug, "dossier", id),
    queryFn: () => prepFetch<unknown>(url(apiBase, id, "/dossier")),
    enabled,
    staleTime: 0,
  });
}

// ─── IA, versions i arxiu ────────────────────────────────────────────────────

export function useOperacioIA(id: string) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: { operacio: OperacioIA; instruccions?: string; minuts?: number }) =>
      prepFetch<{ estat: "PROCESSANT" }>(url(apiBase, id, "/ia"), { method: "POST", body: JSON.stringify(d) }),
    onSuccess: (_r, d) => {
      qc.setQueryData<MocioDetall>(mocKey(slug, "detall", id), (prev) =>
        prev ? { ...prev, iaEstat: "PROCESSANT", iaOperacio: d.operacio, iaFase: "Preparant el dossier", iaError: null } : prev
      );
      // Comença el polling (refetchInterval mira iaEstat)
      void qc.invalidateQueries({ queryKey: mocKey(slug, "detall", id) });
      void qc.invalidateQueries({ queryKey: mocKey(slug, "llista") });
    },
  });
}

export function useRestauraVersio(id: string) {
  const { apiBase } = useMunicipi();
  const desa = useDesaMocio();
  return useMutation({
    mutationFn: (versioId: string) => prepFetch<MocioDetall>(url(apiBase, id, `/versions/${encodeURIComponent(versioId)}/restaurar`), { method: "POST" }),
    onSuccess: desa,
  });
}

export function useArxivaMocio(id: string) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => prepFetch<{ mocioArxiuId: string }>(url(apiBase, id, "/arxivar"), { method: "POST" }),
    onSuccess: (r) => {
      qc.setQueryData<MocioDetall>(mocKey(slug, "detall", id), (prev) => (prev ? { ...prev, mocioArxiuId: r.mocioArxiuId } : prev));
      void qc.invalidateQueries({ queryKey: mocKey(slug, "detall", id) });
      void qc.invalidateQueries({ queryKey: conKey(slug, "mocions") });
      void qc.invalidateQueries({ queryKey: conKey(slug, "resum") });
    },
  });
}

export function urlExportar(apiBase: string, id: string, format: "docx" | "md") {
  return url(apiBase, id, `/exportar?format=${format}`);
}
