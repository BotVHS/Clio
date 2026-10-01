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
} from "@/lib/municipi-plens";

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
    mutationFn: (urls: string[]) =>
      plensFetch<PlensCrearResponse>(`${apiBase}/plens`, { method: "POST", body: JSON.stringify({ urls }) }),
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
    mutationFn: ({ id, ...body }: { id: string; titol?: string; dataPle?: string | null; parlants?: Record<string, string> }) =>
      plensFetch<PleDetall>(`${apiBase}/plens/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: desaDetall,
  });

  const eliminar = useMutation({
    mutationFn: (id: string) => plensFetch<{ ok: true }>(`${apiBase}/plens/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: pleKey(slug, id) });
      refrescaLlista();
    },
  });

  return { crear, accio, editar, eliminar };
}
