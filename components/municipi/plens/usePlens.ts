"use client";

/**
 * Dades de la pestanya «Plens»: llista amb sondeig adaptatiu (ràpid mentre hi
 * ha feines en curs, lent quan tot està aturat), detall i mutacions.
 *
 * El sondeig es pausa sol quan la pestanya del navegador no és visible
 * (React Query no refà consultes en segon pla si refetchIntervalInBackground
 * és fals, que és el valor per defecte).
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import {
  esEstatActiu,
  type PleAccio,
  type PleDetall,
  type PlensCrearResponse,
  type PlensLlistaResponse,
  type Periode,
} from "@/lib/municipi-plens";
import type { AssignarSegmentsInput } from "@/lib/municipi-grups";

export class PlensApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

export async function plensFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json", ...init?.headers } : init?.headers,
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* resposta sense cos JSON */
  }
  if (!res.ok) {
    const d = (data ?? {}) as { error?: string; code?: string };
    throw new PlensApiError(d.error || `Error ${res.status}`, res.status, d.code);
  }
  return data as T;
}

const POLL_ACTIU = 3_000;
const POLL_REPOS = 30_000;

export function plensKey(slug: string) {
  return ["municipi-plens", slug] as const;
}
export function pleKey(slug: string, id: string) {
  return ["municipi-ple", slug, id] as const;
}

export function usePlensLlista(q: string) {
  const { slug, apiBase } = useMunicipi();
  const query = q.trim();
  return useQuery({
    queryKey: [...plensKey(slug), query],
    queryFn: () => plensFetch<PlensLlistaResponse>(`${apiBase}/plens${query ? `?q=${encodeURIComponent(query)}` : ""}`),
    refetchInterval: (qr) => ((qr.state.data?.resum.actius ?? 0) > 0 ? POLL_ACTIU : POLL_REPOS),
    refetchOnWindowFocus: true,
    staleTime: 2_000,
    placeholderData: (prev) => prev,
  });
}

export function usePleDetall(id: string) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: pleKey(slug, id),
    queryFn: () => plensFetch<PleDetall>(`${apiBase}/plens/${encodeURIComponent(id)}`),
    refetchInterval: (qr) => (qr.state.data && esEstatActiu(qr.state.data.estat) ? POLL_ACTIU : false),
    refetchOnWindowFocus: true,
    staleTime: 2_000,
    retry: (n, err) => !(err instanceof PlensApiError && (err.status === 404 || err.status === 403)) && n < 1,
  });
}

/** Mutacions compartides per la llista i el visor. */
export function usePlensMutacions() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();

  const refrescaLlista = () => qc.invalidateQueries({ queryKey: plensKey(slug) });
  const desaDetall = (d: PleDetall) => {
    qc.setQueryData(pleKey(slug, d.id), d);
    refrescaLlista();
  };

  const crear = useMutation({
    mutationFn: ({ urls, metadades }: { urls: string[]; metadades?: PleMetadadesInput }) =>
      plensFetch<PlensCrearResponse>(`${apiBase}/plens`, {
        method: "POST",
        body: JSON.stringify(metadades && Object.keys(metadades).length ? { urls, metadades } : { urls }),
      }),
    onSuccess: refrescaLlista,
  });

  const accio = useMutation({
    mutationFn: ({ id, accio }: { id: string; accio: PleAccio }) =>
      plensFetch<PleDetall>(`${apiBase}/plens/${encodeURIComponent(id)}/accions`, {
        method: "POST",
        body: JSON.stringify({ accio }),
      }),
    onSuccess: desaDetall,
  });

  const editar = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & PleEdicioInput) =>
      plensFetch<PleDetall>(`${apiBase}/plens/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: desaDetall,
  });

  /**
   * Atribució de parlants i torns a regidors, amb actualització optimista: el
   * visor reagrupa els torns a l'instant i es reverteix si l'API falla.
   */
  const assignar = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & AssignacioInput) =>
      plensFetch<PleDetall>(`${apiBase}/plens/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onMutate: async ({ id, ...body }) => {
      const key = pleKey(slug, id);
      await qc.cancelQueries({ queryKey: key });
      const abans = qc.getQueryData<PleDetall>(key);
      if (abans) qc.setQueryData<PleDetall>(key, aplicaAssignacio(abans, body));
      return { abans };
    },
    onError: (_e, { id }, ctx) => {
      if (ctx?.abans) qc.setQueryData(pleKey(slug, id), ctx.abans);
    },
    onSuccess: desaDetall,
  });

  const eliminar = useMutation({
    mutationFn: (id: string) => plensFetch<{ ok: true }>(`${apiBase}/plens/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: pleKey(slug, id) });
      refrescaLlista();
    },
  });

  return { crear, accio, editar, assignar, eliminar };
}

/** Metadades de l'alta (POST /plens): s'apliquen a tots els vídeos creats. */
export interface PleMetadadesInput {
  titol?: string;
  /** "YYYY-MM-DD" */
  dataPle?: string | null;
  /** Mes/any al qual correspon (null o absent = el de dataPle) */
  periode?: Periode | null;
  descripcio?: string | null;
  /** Ordre del dia (un punt per línia) */
  ordreDia?: string | null;
}

/** Camps editables d'un ple (PATCH /plens/{id}). */
export interface PleEdicioInput {
  titol?: string;
  /** "YYYY-MM-DD" o null */
  dataPle?: string | null;
  descripcio?: string | null;
  /** null = el mes de la data de celebració */
  periode?: Periode | null;
  /** Ordre del dia (un punt per línia) o null */
  ordreDia?: string | null;
  parlants?: Record<string, string>;
}

export interface AssignacioInput {
  /** speaker → regidorId (null treu l'assignació); es fusiona amb l'existent */
  parlantsRegidors?: Record<string, string | null>;
  /** regidorId: id = força, "" = no identificat, null = treu la correcció */
  assignarSegments?: AssignarSegmentsInput;
}

/** Mateixa fusió que fa l'API (PATCH /plens/{id}), per a l'actualització optimista. */
export function aplicaAssignacio(ple: PleDetall, body: AssignacioInput): PleDetall {
  let { parlantsRegidors, segmentsRegidors } = ple;
  if (body.parlantsRegidors) {
    parlantsRegidors = { ...parlantsRegidors };
    for (const [k, v] of Object.entries(body.parlantsRegidors)) {
      if (v) parlantsRegidors[k] = v;
      else delete parlantsRegidors[k];
    }
  }
  if (body.assignarSegments) {
    segmentsRegidors = { ...segmentsRegidors };
    const { indexs, regidorId } = body.assignarSegments;
    for (const i of indexs) {
      if (regidorId === null) delete segmentsRegidors[String(i)];
      else segmentsRegidors[String(i)] = regidorId;
    }
  }
  return { ...ple, parlantsRegidors, segmentsRegidors };
}
