"use client";

import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import type {
  IntervencioWithRelations,
  IntervencioWithComissio,
  SessioWithRelations,
  SessioWithIntervencions,
  ComissioWithCounts,
  PaginatedResponse,
  SearchResponse,
} from "./types";

async function fetcher<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Error de xarxa" }));
    throw new Error(error.error || "Error desconegut");
  }
  return res.json();
}

async function mutationFn<T>(url: string, method: string, data?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Error de xarxa" }));
    throw new Error(error.error || "Error desconegut");
  }
  return res.json();
}

// Intervencions
export function useIntervencions(comissioId?: string) {
  return useInfiniteQuery({
    queryKey: ["intervencions", comissioId],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam);
      if (comissioId) params.set("comissioId", comissioId);
      params.set("limit", "20");
      return fetcher<PaginatedResponse<IntervencioWithRelations>>(
        `/api/intervencions?${params}`
      );
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useIntervencio(id: string) {
  return useQuery({
    queryKey: ["intervencio", id],
    queryFn: () => fetcher<IntervencioWithRelations>(`/api/intervencions/${id}`),
    enabled: !!id,
  });
}

export function useCreateIntervencio() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      mutationFn<IntervencioWithComissio>("/api/intervencions", "POST", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["intervencions"] });
    },
  });
}

export function useUpdateIntervencio(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      mutationFn<IntervencioWithComissio>(`/api/intervencions/${id}`, "PUT", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["intervencions"] });
      queryClient.invalidateQueries({ queryKey: ["intervencio", id] });
    },
  });
}

export function useDeleteIntervencio() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      mutationFn<{ success: boolean }>(`/api/intervencions/${id}`, "DELETE"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["intervencions"] });
    },
  });
}

// Sessions
export function useNextSession() {
  return useQuery({
    queryKey: ["sessions", "next"],
    queryFn: () => fetcher<{ data: string } | null>("/api/sessions/next"),
    staleTime: 60_000,
  });
}

export function useSessions(year: number, month: number) {
  return useQuery({
    queryKey: ["sessions", year, month],
    queryFn: () =>
      fetcher<SessioWithRelations[]>(`/api/sessions?year=${year}&month=${month}`),
  });
}

export function useSessio(id: string) {
  return useQuery({
    queryKey: ["sessio", id],
    queryFn: () => fetcher<SessioWithIntervencions>(`/api/sessions/${id}`),
    enabled: !!id,
  });
}

export function useCreateSessio() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      mutationFn<SessioWithRelations>("/api/sessions", "POST", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sessions"] });
    },
  });
}

export function useUpdateSessio() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      mutationFn<SessioWithRelations>(`/api/sessions/${id}`, "PUT", data),
    onSuccess: (_data, { id }) => {
      queryClient.invalidateQueries({ queryKey: ["sessions"] });
      queryClient.invalidateQueries({ queryKey: ["sessio", id] });
    },
  });
}

// Punts d'ordre
export function usePuntsOrdre(sessioId: string) {
  return useQuery({
    queryKey: ["punts-ordre", sessioId],
    queryFn: () => fetcher<unknown[]>(`/api/punts-ordre?sessioId=${sessioId}`),
    enabled: !!sessioId,
  });
}

export function useCreatePuntOrdre() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      mutationFn<unknown>("/api/punts-ordre", "POST", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["punts-ordre"] });
      queryClient.invalidateQueries({ queryKey: ["sessio"] });
    },
  });
}

// Comissions
export function useComissions() {
  return useQuery({
    queryKey: ["comissions"],
    queryFn: () => fetcher<ComissioWithCounts[]>("/api/comissions"),
    staleTime: 5 * 60 * 1000,
  });
}

export function useCreateComissio() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { nom: string; color: string }) =>
      mutationFn<ComissioWithCounts>("/api/comissions", "POST", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["comissions"] }),
  });
}

// Users (admin)
export type UserRecord = { id: string; name: string; email: string; role: string; active: boolean; createdAt: string };

export function useUsers() {
  return useQuery({
    queryKey: ["users"],
    queryFn: () => fetcher<UserRecord[]>("/api/users"),
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      mutationFn<unknown>(`/api/users/${id}`, "PUT", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      fetch(`/api/users/${id}`, { method: "DELETE" }).then(async (r) => {
        if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error || "Error"); }
        return r.json();
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
}

// Cerca
export function useCerca(query: string, filters?: Record<string, string>) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (filters) {
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
  }

  return useQuery({
    queryKey: ["cerca", query, filters],
    queryFn: () => fetcher<SearchResponse>(`/api/cerca?${params}`),
    enabled: query.length > 0,
    staleTime: 30 * 1000,
  });
}
