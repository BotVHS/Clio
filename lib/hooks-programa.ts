"use client";

/**
 * Hooks React Query del Programa electoral (Municipi).
 * Contracte únic de rutes: /api/municipi/programa/** (vegeu app/api/municipi/programa).
 */

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import type {
  ActivitatDTO,
  ComentariDTO,
  EixDTO,
  ElementDTO,
  Paginat,
  ProgramaDetall,
  ProgramaResum,
  PuntDetall,
  PuntResum,
  TaulerDTO,
  VersioDTO,
} from "./programa/types";
import type { ElementEstatT, ProgramaEstatT, PuntEstatT, PrioritatT } from "./programa/constants";
import type { TipusElementT } from "./programa/tipus";

/** Base de l'API del programa a l'espai municipal actual (/api/municipi/{slug}/programa). */
export function useApiPrograma(): string {
  return `${useMunicipi().apiBase}/programa`;
}

export class ApiError extends Error {
  constructor(message: string, public code?: string, public status?: number, public extra?: Record<string, unknown>) {
    super(message);
  }
}

async function fetcher<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Error de xarxa" }));
    throw new ApiError(error.error || "Error desconegut", error.code, res.status, error);
  }
  return res.json();
}

export async function programaMutation<T>(url: string, method: string, data?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Error de xarxa" }));
    throw new ApiError(error.error || "Error desconegut", error.code, res.status, error);
  }
  return res.json();
}

const qs = (o: Record<string, string | number | boolean | undefined | null | string[]>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) { if (v.length) p.set(k, v.join(",")); }
    else p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
};

// ─── Claus de query ──────────────────────────────────────────────────────────

export const qk = {
  programes: ["programes"] as const,
  programa: (id: string) => ["programa", id] as const,
  tauler: (id: string) => ["programa", id, "tauler"] as const,
  punts: (id: string) => ["programa", id, "punts"] as const,
  elements: (programaId: string, f?: object) => ["programa", programaId, "elements", f ?? {}] as const,
  activitat: (programaId: string, puntId?: string) => ["programa", programaId, "activitat", puntId ?? null] as const,
  assignables: (id: string) => ["programa", id, "assignables"] as const,
  punt: (puntId: string) => ["programa-punt", puntId] as const,
  comentaris: (puntId: string) => ["programa-punt", puntId, "comentaris"] as const,
  versions: (puntId: string) => ["programa-punt", puntId, "versions"] as const,
  suggeriments: (puntId: string) => ["programa-punt", puntId, "suggeriments"] as const,
};

/** Invalida tot el que depèn d'un programa (i opcionalment d'un punt). */
export function useInvalidaPrograma() {
  const qc = useQueryClient();
  return (programaId?: string | null, puntId?: string | null) => {
    if (programaId) qc.invalidateQueries({ queryKey: ["programa", programaId] });
    if (puntId) qc.invalidateQueries({ queryKey: ["programa-punt", puntId] });
    qc.invalidateQueries({ queryKey: qk.programes });
  };
}

// ─── Programes ───────────────────────────────────────────────────────────────

export function useProgrames() {
  const api = useApiPrograma();
  return useQuery({
    queryKey: qk.programes,
    queryFn: () => fetcher<{ items: ProgramaResum[]; potCrear: boolean }>(api),
  });
}

export interface CrearProgramaBody {
  eleccioAny: number;
  titol: string;
  lema?: string | null;
  capLlistaNom?: string | null;
  dataEleccions?: string | null;
  eixos?: "PER_DEFECTE" | "BUIT";
  /** Programa anterior de l'espai del qual es copien eixos i punts */
  basatEnId?: string | null;
}

export function useCrearPrograma() {
  const api = useApiPrograma();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CrearProgramaBody) => programaMutation<ProgramaResum>(api, "POST", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.programes }),
  });
}

export function usePrograma(id: string) {
  const api = useApiPrograma();
  return useQuery({ queryKey: qk.programa(id), queryFn: () => fetcher<ProgramaDetall>(`${api}/${id}`), enabled: !!id });
}

export function useActualitzarPrograma(id: string) {
  const api = useApiPrograma();
  const inv = useInvalidaPrograma();
  return useMutation({
    mutationFn: (body: Partial<Omit<ProgramaDetall, "id">>) => programaMutation<ProgramaDetall>(`${api}/${id}`, "PATCH", body),
    onSuccess: () => inv(id),
  });
}

export function useCanviarEstatPrograma(id: string) {
  const api = useApiPrograma();
  const inv = useInvalidaPrograma();
  return useMutation({
    mutationFn: (estat: ProgramaEstatT) => programaMutation<ProgramaDetall>(`${api}/${id}/estat`, "POST", { estat }),
    onSuccess: () => inv(id),
  });
}

export function useEliminarPrograma(id: string) {
  const api = useApiPrograma();
  const inv = useInvalidaPrograma();
  return useMutation({
    mutationFn: () => programaMutation<{ ok: true }>(`${api}/${id}`, "DELETE"),
    onSuccess: () => inv(),
  });
}

export function useTauler(id: string) {
  const api = useApiPrograma();
  return useQuery({ queryKey: qk.tauler(id), queryFn: () => fetcher<TaulerDTO>(`${api}/${id}/tauler`), enabled: !!id });
}

export function useActivitat(programaId: string, puntId?: string) {
  const api = useApiPrograma();
  return useInfiniteQuery({
    queryKey: qk.activitat(programaId, puntId),
    queryFn: ({ pageParam }) => fetcher<Paginat<ActivitatDTO>>(`${api}/${programaId}/activitat${qs({ puntId, cursor: pageParam })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.nextCursor ?? undefined,
    enabled: !!programaId,
  });
}

// ─── Equip ───────────────────────────────────────────────────────────────────

export function useAssignables(programaId: string) {
  const api = useApiPrograma();
  return useQuery({
    queryKey: qk.assignables(programaId),
    queryFn: () => fetcher<{ id: string; name: string; rol: string }[]>(`${api}/${programaId}/membres/assignables`),
    enabled: !!programaId,
    staleTime: 5 * 60_000,
  });
}

// ─── Eixos ───────────────────────────────────────────────────────────────────

export function useEixosMutacions(programaId: string) {
  const api = useApiPrograma();
  const inv = useInvalidaPrograma();
  const onSuccess = () => inv(programaId);
  return {
    crear: useMutation({ mutationFn: (b: { nom: string; descripcio?: string | null; color?: string | null }) => programaMutation<EixDTO>(`${api}/${programaId}/eixos`, "POST", b), onSuccess }),
    actualitzar: useMutation({ mutationFn: (b: { eixId: string; nom?: string; descripcio?: string | null; color?: string | null }) => programaMutation<{ ok: true }>(`${api}/${programaId}/eixos/${b.eixId}`, "PATCH", b), onSuccess }),
    eliminar: useMutation({ mutationFn: (eixId: string) => programaMutation<{ ok: true }>(`${api}/${programaId}/eixos/${eixId}`, "DELETE"), onSuccess }),
    ordenar: useMutation({ mutationFn: (ids: string[]) => programaMutation<{ ok: true }>(`${api}/${programaId}/eixos/ordre`, "PUT", { ids }), onSuccess }),
  };
}

// ─── Punts ───────────────────────────────────────────────────────────────────

export function usePunts(programaId: string) {
  const api = useApiPrograma();
  return useQuery({ queryKey: qk.punts(programaId), queryFn: () => fetcher<PuntResum[]>(`${api}/${programaId}/punts`), enabled: !!programaId });
}

export interface CrearPuntBody {
  titol: string;
  eixId?: string | null;
  resum?: string | null;
  prioritat?: PrioritatT;
  responsableId?: string | null;
  dataLimit?: string | null;
  ambits?: string[];
}

export function useCrearPunt(programaId: string) {
  const api = useApiPrograma();
  const inv = useInvalidaPrograma();
  return useMutation({
    mutationFn: (b: CrearPuntBody) => programaMutation<PuntResum>(`${api}/${programaId}/punts`, "POST", b),
    onSuccess: () => inv(programaId),
  });
}

export function useOrdenarPunts(programaId: string) {
  const api = useApiPrograma();
  const inv = useInvalidaPrograma();
  return useMutation({
    mutationFn: (items: { id: string; eixId: string | null; ordre: number }[]) => programaMutation<{ ok: true }>(`${api}/${programaId}/punts/ordre`, "PUT", { items }),
    onSuccess: () => inv(programaId),
  });
}

export function usePunt(puntId: string) {
  const api = useApiPrograma();
  return useQuery({ queryKey: qk.punt(puntId), queryFn: () => fetcher<PuntDetall>(`${api}/punts/${puntId}`), enabled: !!puntId });
}

export function useActualitzarPunt(puntId: string, programaId?: string) {
  const api = useApiPrograma();
  const qc = useQueryClient();
  const inv = useInvalidaPrograma();
  return useMutation({
    mutationFn: (b: Record<string, unknown>) => programaMutation<PuntDetall>(`${api}/punts/${puntId}`, "PATCH", b),
    onSuccess: (data) => {
      qc.setQueryData(qk.punt(puntId), data);
      inv(programaId ?? data.programaId);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === "CONFLICTE") qc.invalidateQueries({ queryKey: qk.punt(puntId) });
    },
  });
}

export function useEliminarPunt(puntId: string, programaId: string) {
  const api = useApiPrograma();
  const inv = useInvalidaPrograma();
  return useMutation({
    mutationFn: () => programaMutation<{ ok: true }>(`${api}/punts/${puntId}`, "DELETE"),
    onSuccess: () => inv(programaId),
  });
}

export function useCanviarEstatPunt(puntId: string, programaId?: string) {
  const api = useApiPrograma();
  const qc = useQueryClient();
  const inv = useInvalidaPrograma();
  return useMutation({
    mutationFn: (b: { estat: PuntEstatT; comentari?: string | null }) => programaMutation<PuntDetall>(`${api}/punts/${puntId}/estat`, "POST", b),
    onSuccess: (data) => {
      qc.setQueryData(qk.punt(puntId), data);
      inv(programaId ?? data.programaId, puntId);
    },
  });
}

export function useDesarTextDefinitiu(puntId: string, programaId?: string) {
  const api = useApiPrograma();
  const qc = useQueryClient();
  const inv = useInvalidaPrograma();
  return useMutation({
    mutationFn: (b: { text: string; motiu?: string | null; versioBase?: number; origen?: "MANUAL" | "IA" }) =>
      programaMutation<PuntDetall>(`${api}/punts/${puntId}/text-definitiu`, "PUT", b),
    onSuccess: (data) => {
      qc.setQueryData(qk.punt(puntId), data);
      inv(programaId ?? data.programaId, puntId);
    },
  });
}

export function useVersions(puntId: string) {
  const api = useApiPrograma();
  return useQuery({ queryKey: qk.versions(puntId), queryFn: () => fetcher<VersioDTO[]>(`${api}/punts/${puntId}/versions`), enabled: !!puntId });
}

export function useVersio(puntId: string, numero: number | null) {
  const api = useApiPrograma();
  return useQuery({
    queryKey: [...qk.versions(puntId), numero],
    queryFn: () => fetcher<VersioDTO & { snapshot: unknown }>(`${api}/punts/${puntId}/versions/${numero}`),
    enabled: !!puntId && numero != null,
  });
}

export function useRestaurarVersio(puntId: string, programaId?: string) {
  const api = useApiPrograma();
  const inv = useInvalidaPrograma();
  return useMutation({
    mutationFn: (numero: number) => programaMutation<PuntDetall>(`${api}/punts/${puntId}/versions/${numero}/restaurar`, "POST"),
    onSuccess: (d) => inv(programaId ?? d.programaId, puntId),
  });
}

// ─── Elements ────────────────────────────────────────────────────────────────

export interface FiltresElementsQuery {
  puntId?: string;
  relacionats?: boolean;
  sensePunt?: boolean;
  tipus?: TipusElementT[];
  estat?: ElementEstatT[];
  origen?: string[];
  assignatId?: string;
  q?: string;
}

export function useElements(programaId: string, f: FiltresElementsQuery, opts: { enabled?: boolean } = {}) {
  const api = useApiPrograma();
  return useQuery({
    queryKey: qk.elements(programaId, f),
    queryFn: () =>
      fetcher<Paginat<ElementDTO>>(
        `${api}/${programaId}/elements${qs({
          puntId: f.puntId, relacionats: f.relacionats ? 1 : undefined, sensePunt: f.sensePunt ? 1 : undefined,
          tipus: f.tipus, estat: f.estat, origen: f.origen, assignatId: f.assignatId, q: f.q, limit: 500,
        })}`
      ),
    enabled: !!programaId && opts.enabled !== false,
  });
}

export interface CrearElementBody {
  tipus: TipusElementT;
  puntId?: string | null;
  puntIds?: string[];
  titol: string;
  contingut?: string | null;
  dades?: Record<string, unknown> | null;
  estat?: ElementEstatT;
  prioritat?: PrioritatT | null;
  data?: string | null;
  assignatId?: string | null;
  dataLimit?: string | null;
  parentId?: string | null;
  vincle?: { tipus: string; id: string } | null;
  confidencial?: boolean;
}

export function useElementMutacions(programaId: string, puntId?: string | null) {
  const api = useApiPrograma();
  const inv = useInvalidaPrograma();
  const onSuccess = () => inv(programaId, puntId);
  return {
    crear: useMutation({ mutationFn: (b: CrearElementBody) => programaMutation<ElementDTO>(`${api}/${programaId}/elements`, "POST", b), onSuccess }),
    /** `origenIA`: nom de l'operació IA de la qual provenen (queden en PENDENT amb origen IA) */
    crearLot: useMutation({
      mutationFn: (b: { items: CrearElementBody[]; origenIA?: string }) =>
        programaMutation<{ creats: ElementDTO[]; errors: { index: number; error: string }[] }>(`${api}/${programaId}/elements/lot`, "POST", b),
      onSuccess,
    }),
    actualitzar: useMutation({
      mutationFn: ({ id, ...b }: { id: string } & Record<string, unknown>) => programaMutation<ElementDTO>(`${api}/elements/${id}`, "PATCH", b),
      onSuccess,
    }),
    eliminar: useMutation({ mutationFn: (id: string) => programaMutation<{ ok: true }>(`${api}/elements/${id}`, "DELETE"), onSuccess }),
    votar: useMutation({ mutationFn: (id: string) => programaMutation<ElementDTO>(`${api}/elements/${id}/vot`, "POST"), onSuccess }),
    convertir: useMutation({
      mutationFn: ({ id, ...b }: { id: string; puntId?: string | null; titol?: string; contingut?: string | null }) =>
        programaMutation<ElementDTO>(`${api}/elements/${id}/convertir`, "POST", b),
      onSuccess,
    }),
    fusionar: useMutation({
      mutationFn: ({ id, ambIds }: { id: string; ambIds: string[] }) => programaMutation<ElementDTO>(`${api}/elements/${id}/fusionar`, "POST", { ambIds }),
      onSuccess,
    }),
  };
}

/** Puja un fitxer (acta, document de treball) creant l'element alhora. */
export async function pujarFitxerElement(
  api: string,
  programaId: string,
  fitxer: File,
  camps: { tipus: "ACTA" | "NOTA"; titol: string; puntId?: string | null; puntIds?: string[]; data?: string | null; contingut?: string | null; dades?: Record<string, unknown> }
): Promise<ElementDTO> {
  const fd = new FormData();
  fd.set("file", fitxer);
  fd.set("meta", JSON.stringify(camps));
  const res = await fetch(`${api}/${programaId}/elements/pujar`, { method: "POST", body: fd });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Error de xarxa" }));
    throw new ApiError(error.error || "Error pujant el fitxer", error.code, res.status);
  }
  return res.json();
}

export const urlFitxerElement = (api: string, elementId: string) => `${api}/elements/${elementId}/fitxer`;

// ─── Comentaris ──────────────────────────────────────────────────────────────

export function useComentaris(puntId: string) {
  const api = useApiPrograma();
  return useQuery({ queryKey: qk.comentaris(puntId), queryFn: () => fetcher<ComentariDTO[]>(`${api}/punts/${puntId}/comentaris`), enabled: !!puntId });
}

export function useComentariMutacions(puntId: string, programaId?: string) {
  const api = useApiPrograma();
  const inv = useInvalidaPrograma();
  const onSuccess = () => inv(programaId, puntId);
  return {
    crear: useMutation({ mutationFn: (b: { text: string; elementId?: string | null }) => programaMutation<ComentariDTO>(`${api}/punts/${puntId}/comentaris`, "POST", b), onSuccess }),
    actualitzar: useMutation({
      mutationFn: ({ id, ...b }: { id: string; text?: string; resolt?: boolean }) => programaMutation<ComentariDTO>(`${api}/comentaris/${id}`, "PATCH", b),
      onSuccess,
    }),
    eliminar: useMutation({ mutationFn: (id: string) => programaMutation<{ ok: true }>(`${api}/comentaris/${id}`, "DELETE"), onSuccess }),
  };
}

// ─── Suggeriments de material relacionat ─────────────────────────────────────

export interface SuggerimentMaterial {
  tipus: string;
  id: string;
  titol: string;
  data: string | null;
  extracte: string | null;
  score: number;
  url: string | null;
}

export function useSuggerimentsPunt(puntId: string, enabled = true) {
  const api = useApiPrograma();
  return useQuery({
    queryKey: qk.suggeriments(puntId),
    queryFn: () => fetcher<{ items: SuggerimentMaterial[] }>(`${api}/punts/${puntId}/suggeriments`),
    enabled: !!puntId && enabled,
    staleTime: 10 * 60_000,
  });
}

// ─── IA (NDJSON) ─────────────────────────────────────────────────────────────

export type IAEvent =
  | { type: "step"; message: string }
  | { type: "done"; resultat: Record<string, unknown> }
  | { type: "error"; error: string };

/**
 * Executa una operació de l'assistent IA en streaming NDJSON.
 * `ambit`: "punt" (POST /punts/:id/ia) o "programa" (POST /:programaId/ia).
 */
export async function executaIA(
  api: string,
  ambit: { punt: string } | { programa: string },
  operacio: string,
  params: Record<string, unknown>,
  onEvent: (e: IAEvent) => void,
  signal?: AbortSignal
): Promise<Record<string, unknown> | null> {
  const url = "punt" in ambit ? `${api}/punts/${ambit.punt}/ia` : `${api}/${ambit.programa}/ia`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operacio, params }),
    signal,
  });
  if (!res.ok || !res.body) {
    const error = await res.json().catch(() => ({ error: "Error de xarxa" }));
    const ev = { type: "error" as const, error: error.error || "Error executant l'assistent" };
    onEvent(ev);
    return null;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let resultat: Record<string, unknown> | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const ev = JSON.parse(line) as IAEvent;
        if (ev.type === "done") resultat = ev.resultat;
        onEvent(ev);
      } catch {
        /* línia incompleta */
      }
    }
  }
  return resultat;
}

// ─── Exportació ──────────────────────────────────────────────────────────────

export type DocumentPunt = "informe_treball" | "document_definitiu" | "fitxa_debat";
export type DocumentPrograma = "programa_complet" | "argumentari";
export type FormatDocument = "md" | "html" | "docx";

export const urlExportPunt = (api: string, puntId: string, document: DocumentPunt, format: FormatDocument, extra: Record<string, string> = {}) =>
  `${api}/punts/${puntId}/exportar${qs({ document, format, ...extra })}`;

export const urlExportPrograma = (api: string, programaId: string, document: DocumentPrograma, format: FormatDocument, extra: Record<string, string> = {}) =>
  `${api}/${programaId}/exportar${qs({ document, format, ...extra })}`;
