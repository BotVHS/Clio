"use client";

/**
 * «Preparar el ple» — consultes i mutacions de l'API (react-query).
 * Contracte: lib/municipi-preparacio-api.ts.
 */

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import type {
  DocumentPreparacio,
  EstatInforme,
  MissatgeXat,
  PreparacioDetall,
  PreparacioLlista,
  PreparacioPatch,
  TipusDocumentPreparacio,
  TipusSessio,
} from "@/lib/municipi-preparacio-api";

export class PreparacioApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

/** fetch JSON amb missatge d'error de l'API ({ error }) */
export async function prepFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const esJson = init?.body && typeof init.body === "string";
  const res = await fetch(url, { ...init, headers: esJson ? { "Content-Type": "application/json", ...init?.headers } : init?.headers });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* sense cos JSON */
  }
  if (!res.ok) {
    const d = (data ?? {}) as { error?: string; code?: string };
    const msg =
      d.error ||
      (res.status === 403 ? "El teu rol no permet fer aquesta acció." : res.status === 404 ? "No s'ha trobat el projecte." : `Error ${res.status}`);
    throw new PreparacioApiError(msg, res.status, d.code);
  }
  return data as T;
}

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : "S'ha produït un error inesperat.";
}

export function prepKey(slug: string, ...rest: unknown[]) {
  return ["municipi-preparacio", slug, ...rest] as const;
}

// ─── Llista ──────────────────────────────────────────────────────────────────

export function usePreparacions() {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: prepKey(slug, "llista"),
    queryFn: () => prepFetch<{ items: PreparacioLlista[] }>(`${apiBase}/preparacions`).then((r) => r.items),
    // Mentre algun informe es genera, el refresquem perquè l'estat de les targetes sigui viu
    refetchInterval: (q) => (q.state.data?.some((p) => p.informeEstat === "PROCESSANT" || p.informeEstat === "PENDENT") ? 5_000 : false),
    staleTime: 5_000,
  });
}

export function useCrearPreparacio() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dades: { titol: string; dataPle: string | null; tipusSessio?: TipusSessio; organNom?: string | null }) =>
      prepFetch<PreparacioDetall>(`${apiBase}/preparacions`, { method: "POST", body: JSON.stringify(dades) }),
    onSuccess: (p) => {
      qc.setQueryData(prepKey(slug, "detall", p.id, null), p);
      void qc.invalidateQueries({ queryKey: prepKey(slug, "llista") });
    },
  });
}

// ─── Detall ──────────────────────────────────────────────────────────────────

export function usePreparacio(id: string, versioId: string | null) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: prepKey(slug, "detall", id, versioId),
    queryFn: () =>
      prepFetch<PreparacioDetall>(`${apiBase}/preparacions/${encodeURIComponent(id)}${versioId ? `?informe=${encodeURIComponent(versioId)}` : ""}`),
    placeholderData: (prev) => prev,
    staleTime: 10_000,
    retry: (n, e) => !(e instanceof PreparacioApiError && (e.status === 404 || e.status === 403)) && n < 2,
  });
}

/**
 * Desa la resposta (PreparacioDetall) a la memòria cau de totes les versions
 * obertes del projecte. Si l'usuari mira una versió antiga de l'informe, la conserva.
 */
export function useDesaDetall(id: string) {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return useCallback(
    (p: PreparacioDetall) => {
      qc.setQueriesData<PreparacioDetall>({ queryKey: prepKey(slug, "detall", id) }, (prev) => {
        if (!prev) return p;
        const mateixaVersio = !prev.informe || prev.informe.id === p.informe?.id;
        return mateixaVersio ? p : { ...p, informe: prev.informe };
      });
      void qc.invalidateQueries({ queryKey: prepKey(slug, "llista") });
    },
    [qc, slug, id]
  );
}

export function usePatchPreparacio(id: string) {
  const { apiBase } = useMunicipi();
  const desa = useDesaDetall(id);
  return useMutation({
    mutationFn: (patch: PreparacioPatch) =>
      prepFetch<PreparacioDetall>(`${apiBase}/preparacions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: desa,
  });
}

export function useEsborraPreparacio() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => prepFetch<{ ok: true }>(`${apiBase}/preparacions/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.setQueryData<PreparacioLlista[]>(prepKey(slug, "llista"), (prev) => prev?.filter((p) => p.id !== id));
      qc.removeQueries({ queryKey: prepKey(slug, "detall", id) });
    },
  });
}

export function useAutoseleccio(id: string) {
  const { apiBase } = useMunicipi();
  const desa = useDesaDetall(id);
  return useMutation({
    mutationFn: (opts: { dies?: number; decrets?: boolean; juntes?: boolean }) =>
      prepFetch<PreparacioDetall>(`${apiBase}/preparacions/${encodeURIComponent(id)}/autoseleccio`, { method: "POST", body: JSON.stringify(opts) }),
    onSuccess: desa,
  });
}

// ─── Documents ───────────────────────────────────────────────────────────────

export function urlDocument(apiBase: string, prepId: string, docId: string, inline = false) {
  return `${apiBase}/preparacions/${encodeURIComponent(prepId)}/documents/${encodeURIComponent(docId)}${inline ? "?inline=1" : ""}`;
}

/** Actualitza la llista de documents a la memòria cau (sense tornar a demanar el detall) */
function useActualitzaDocs(id: string) {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return useCallback(
    (fn: (docs: DocumentPreparacio[]) => DocumentPreparacio[]) => {
      qc.setQueriesData<PreparacioDetall>({ queryKey: prepKey(slug, "detall", id) }, (prev) =>
        prev ? { ...prev, documents: fn(prev.documents), nDocuments: fn(prev.documents).length } : prev
      );
      void qc.invalidateQueries({ queryKey: prepKey(slug, "llista") });
    },
    [qc, slug, id]
  );
}

export function usePujaDocument(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaDocs(id);
  return useMutation({
    mutationFn: (d: { file: File; tipus: TipusDocumentPreparacio; grupId: string | null }) => {
      const fd = new FormData();
      fd.set("file", d.file);
      fd.set("tipus", d.tipus);
      if (d.grupId) fd.set("grupId", d.grupId);
      return prepFetch<DocumentPreparacio>(`${apiBase}/preparacions/${encodeURIComponent(id)}/documents`, { method: "POST", body: fd });
    },
    onSuccess: (doc) => actualitza((docs) => [...docs, doc]),
  });
}

export function useEnganxaDocument(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaDocs(id);
  return useMutation({
    mutationFn: (d: { tipus: TipusDocumentPreparacio; nom: string; text: string; grupId: string | null }) =>
      prepFetch<DocumentPreparacio>(`${apiBase}/preparacions/${encodeURIComponent(id)}/documents`, { method: "POST", body: JSON.stringify(d) }),
    onSuccess: (doc) => actualitza((docs) => [...docs, doc]),
  });
}

export function useAfegeixConeixement(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaDocs(id);
  return useMutation({
    mutationFn: (d: { textIds: string[]; mocioArxiuIds: string[] }) =>
      prepFetch<{ documents: DocumentPreparacio[]; omesos: Array<{ id: string; motiu: string }> }>(
        `${apiBase}/preparacions/${encodeURIComponent(id)}/documents/coneixement`,
        { method: "POST", body: JSON.stringify(d) }
      ),
    onSuccess: (r) => actualitza((docs) => [...docs, ...r.documents]),
  });
}

export function useAfegeixReunions(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaDocs(id);
  return useMutation({
    mutationFn: (d: { reunioIds: string[]; confidencial: boolean }) =>
      prepFetch<{ documents: DocumentPreparacio[]; omesos: Array<{ id: string; motiu: string }>; confidencials: number }>(
        `${apiBase}/preparacions/${encodeURIComponent(id)}/documents/reunions`,
        { method: "POST", body: JSON.stringify(d) }
      ),
    onSuccess: (r) => actualitza((docs) => [...docs, ...r.documents]),
  });
}

export function usePatchDocument(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaDocs(id);
  return useMutation({
    mutationFn: ({ docId, ...patch }: { docId: string; tipus?: TipusDocumentPreparacio; grupId?: string | null; nom?: string }) =>
      prepFetch<DocumentPreparacio>(`${apiBase}/preparacions/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    // Optimista: el select canvia a l'acte
    onMutate: ({ docId, ...patch }) => actualitza((docs) => docs.map((d) => (d.id === docId ? { ...d, ...patch } : d))),
    onSuccess: (doc) => actualitza((docs) => docs.map((d) => (d.id === doc.id ? doc : d))),
  });
}

export function useEsborraDocument(id: string) {
  const { apiBase } = useMunicipi();
  const actualitza = useActualitzaDocs(id);
  return useMutation({
    mutationFn: (docId: string) =>
      prepFetch<{ ok: true }>(`${apiBase}/preparacions/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`, { method: "DELETE" }),
    onSuccess: (_r, docId) => actualitza((docs) => docs.filter((d) => d.id !== docId)),
  });
}

// ─── Informe ─────────────────────────────────────────────────────────────────

export interface EstatGeneracio {
  estat: EstatInforme | null;
  error: string | null;
  fase: string | null;
  darrerInformeId: string | null;
  darrerInformeAt: string | null;
}

/** Seguiment de la generació: consulta cada 3 s mentre és en curs. */
export function useEstatInforme(id: string, actiu: boolean) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: prepKey(slug, "informe-estat", id),
    queryFn: () => prepFetch<EstatGeneracio>(`${apiBase}/preparacions/${encodeURIComponent(id)}/informe`),
    enabled: actiu,
    refetchInterval: (q) => {
      const e = q.state.data?.estat;
      return !q.state.data || e === "PROCESSANT" || e === "PENDENT" ? 3_000 : false;
    },
    refetchIntervalInBackground: true,
    staleTime: 0,
  });
}

export function useGeneraInforme(id: string) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => prepFetch<{ estat: EstatInforme }>(`${apiBase}/preparacions/${encodeURIComponent(id)}/informe`, { method: "POST" }),
    onSuccess: (r) => {
      qc.setQueriesData<PreparacioDetall>({ queryKey: prepKey(slug, "detall", id) }, (prev) =>
        prev ? { ...prev, informeEstat: r.estat, informeError: null, informeFase: prev.informeFase ?? "Preparant el dossier" } : prev
      );
      qc.setQueryData<EstatGeneracio>(prepKey(slug, "informe-estat", id), (prev) => ({
        estat: r.estat,
        error: null,
        fase: "Preparant el dossier",
        darrerInformeId: prev?.darrerInformeId ?? null,
        darrerInformeAt: prev?.darrerInformeAt ?? null,
      }));
      void qc.invalidateQueries({ queryKey: prepKey(slug, "llista") });
    },
  });
}

// ─── Xat ─────────────────────────────────────────────────────────────────────

export function useXat(id: string) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: prepKey(slug, "xat", id),
    queryFn: () => prepFetch<{ missatges: MissatgeXat[]; model: string | null }>(`${apiBase}/preparacions/${encodeURIComponent(id)}/xat`),
    staleTime: 30_000,
  });
}

export function usePreguntaXat(id: string) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const key = prepKey(slug, "xat", id);
  type Dades = { missatges: MissatgeXat[]; model: string | null };
  return useMutation({
    mutationFn: (missatge: string) =>
      prepFetch<{ pregunta: MissatgeXat; resposta: MissatgeXat }>(`${apiBase}/preparacions/${encodeURIComponent(id)}/xat`, {
        method: "POST",
        body: JSON.stringify({ missatge }),
      }),
    // La pregunta apareix a l'acte (provisional) mentre la IA respon
    onMutate: (missatge) => {
      const provisional: MissatgeXat = { id: `tmp-${Date.now()}`, role: "user", content: missatge, model: null, createdAt: new Date().toISOString() };
      qc.setQueryData<Dades>(key, (prev) => ({ model: prev?.model ?? null, missatges: [...(prev?.missatges ?? []), provisional] }));
      return { provisional };
    },
    onSuccess: (r, _m, ctx) => {
      qc.setQueryData<Dades>(key, (prev) => ({
        model: prev?.model ?? null,
        missatges: [...(prev?.missatges ?? []).filter((m) => m.id !== ctx?.provisional.id), r.pregunta, r.resposta],
      }));
    },
    onError: () => {
      // El servidor pot haver desat la pregunta: tornem a llegir l'historial
      void qc.invalidateQueries({ queryKey: key });
    },
  });
}

export function useBuidaXat(id: string) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => prepFetch<{ ok: true }>(`${apiBase}/preparacions/${encodeURIComponent(id)}/xat`, { method: "DELETE" }),
    onSuccess: () =>
      qc.setQueryData<{ missatges: MissatgeXat[]; model: string | null }>(prepKey(slug, "xat", id), (prev) => ({ model: prev?.model ?? null, missatges: [] })),
  });
}
