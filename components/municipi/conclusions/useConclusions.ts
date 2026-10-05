"use client";

/**
 * «Conclusions del ple» — consultes i mutacions de l'API (react-query).
 * Contracte: lib/municipi-conclusions-api.ts.
 *
 * L'estat de la generació (estat/fase/error) ve dins del mateix detall: mentre
 * és en curs, el detall es torna a demanar cada 3 s.
 */

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { PreparacioApiError, prepFetch, prepKey } from "@/components/municipi/preparacio/usePreparacio";
import type { EstatInforme } from "@/lib/municipi-preparacio-api";
import type {
  ConclusionsDetall,
  ConclusionsPatch,
  DocumentConclusions,
  TipusDocumentConclusions,
} from "@/lib/municipi-conclusions-api";

export { PreparacioApiError, errorText } from "@/components/municipi/preparacio/usePreparacio";

function base(apiBase: string, id: string) {
  return `${apiBase}/preparacions/${encodeURIComponent(id)}/conclusions`;
}

export function conclKey(slug: string, id: string, ...rest: unknown[]) {
  return prepKey(slug, "conclusions", id, ...rest);
}

export function urlDocumentConclusions(apiBase: string, prepId: string, docId: string) {
  return `${base(apiBase, prepId)}/documents/${encodeURIComponent(docId)}`;
}

export function urlDossierConclusions(apiBase: string, prepId: string) {
  return `${base(apiBase, prepId)}/dossier`;
}

export function urlPdfConclusions(apiBase: string, prepId: string, versioId: string | null) {
  return `${base(apiBase, prepId)}/pdf${versioId ? `?versio=${encodeURIComponent(versioId)}` : ""}`;
}

export function esEnCurs(e: EstatInforme | null | undefined): boolean {
  return e === "PROCESSANT" || e === "PENDENT";
}

// ─── Detall ──────────────────────────────────────────────────────────────────

export function useConclusions(id: string, versioId: string | null) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: conclKey(slug, id, "detall", versioId),
    queryFn: () => prepFetch<ConclusionsDetall>(`${base(apiBase, id)}${versioId ? `?versio=${encodeURIComponent(versioId)}` : ""}`),
    placeholderData: (prev) => prev,
    staleTime: 10_000,
    // Seguiment de la generació en segon pla
    refetchInterval: (q) => (esEnCurs(q.state.data?.estat) ? 3_000 : false),
    refetchIntervalInBackground: true,
    retry: (n, e) => !(e instanceof PreparacioApiError && (e.status === 404 || e.status === 403)) && n < 2,
  });
}

/** Desa la resposta a totes les versions obertes (conserva la versió antiga que s'està mirant). */
function useDesaDetall(id: string) {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return useCallback(
    (d: ConclusionsDetall) => {
      qc.setQueriesData<ConclusionsDetall>({ queryKey: conclKey(slug, id, "detall") }, (prev) => {
        if (!prev) return d;
        const mateixa = !prev.conclusions || prev.conclusions.id === d.conclusions?.id;
        return mateixa ? d : { ...d, conclusions: prev.conclusions };
      });
    },
    [qc, slug, id]
  );
}

/** Aplica un canvi a la memòria cau de totes les versions del detall */
function useActualitza(id: string) {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return useCallback(
    (fn: (d: ConclusionsDetall) => ConclusionsDetall) => {
      qc.setQueriesData<ConclusionsDetall>({ queryKey: conclKey(slug, id, "detall") }, (prev) => (prev ? fn(prev) : prev));
    },
    [qc, slug, id]
  );
}

export function usePatchConclusions(id: string) {
  const { apiBase } = useMunicipi();
  const desa = useDesaDetall(id);
  return useMutation({
    mutationFn: (patch: ConclusionsPatch) => prepFetch<ConclusionsDetall>(base(apiBase, id), { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: desa,
  });
}

export function useGeneraConclusions(id: string) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const actualitza = useActualitza(id);
  return useMutation({
    mutationFn: () => prepFetch<{ estat: EstatInforme }>(base(apiBase, id), { method: "POST" }),
    onSuccess: (r) => {
      actualitza((d) => ({ ...d, estat: r.estat, error: null, fase: d.fase && esEnCurs(d.estat) ? d.fase : "Preparant el dossier" }));
      // Força el seguiment immediat
      void qc.invalidateQueries({ queryKey: conclKey(slug, id, "detall") });
    },
  });
}

// ─── Documents ───────────────────────────────────────────────────────────────

function useActualitzaDocs(id: string) {
  const actualitza = useActualitza(id);
  return useCallback(
    (fn: (docs: DocumentConclusions[]) => DocumentConclusions[]) => actualitza((d) => ({ ...d, documents: fn(d.documents) })),
    [actualitza]
  );
}

export function usePujaDocumentConclusions(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaDocs(id);
  return useMutation({
    mutationFn: (d: { file: File; tipus: TipusDocumentConclusions }) => {
      const fd = new FormData();
      fd.set("file", d.file);
      fd.set("tipus", d.tipus);
      return prepFetch<DocumentConclusions>(`${base(apiBase, id)}/documents`, { method: "POST", body: fd });
    },
    onSuccess: (doc) => actualitza((docs) => [...docs, doc]),
  });
}

export function useEnganxaDocumentConclusions(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaDocs(id);
  return useMutation({
    mutationFn: (d: { tipus: TipusDocumentConclusions; nom: string; text: string }) =>
      prepFetch<DocumentConclusions>(`${base(apiBase, id)}/documents`, { method: "POST", body: JSON.stringify(d) }),
    onSuccess: (doc) => actualitza((docs) => [...docs, doc]),
  });
}

export function usePatchDocumentConclusions(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaDocs(id);
  return useMutation({
    mutationFn: ({ docId, ...patch }: { docId: string; tipus?: TipusDocumentConclusions; nom?: string }) =>
      prepFetch<DocumentConclusions>(urlDocumentConclusions(apiBase, id, docId), { method: "PATCH", body: JSON.stringify(patch) }),
    onMutate: ({ docId, ...patch }) => actualitza((docs) => docs.map((d) => (d.id === docId ? { ...d, ...patch } : d))),
    onSuccess: (doc) => actualitza((docs) => docs.map((d) => (d.id === doc.id ? doc : d))),
  });
}

export function useEsborraDocumentConclusions(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaDocs(id);
  return useMutation({
    mutationFn: (docId: string) => prepFetch<{ ok: true }>(urlDocumentConclusions(apiBase, id, docId), { method: "DELETE" }),
    onSuccess: (_r, docId) => actualitza((docs) => docs.filter((d) => d.id !== docId)),
  });
}
