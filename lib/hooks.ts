"use client";

import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import type {
  IntervencioWithRelations,
  IntervencioWithComissio,
  ComissioWithCounts,
  PaginatedResponse,
  SearchResponse,
  CompteSocialWithCounts,
  PaginatedPostsResponse,
  PropostaResolucioDetail,
  PaginatedPropostesResponse,
  MunicipiDecretDetail,
  PaginatedMunicipiDecretsResponse,
} from "./types";
import type { CompteSocialCreateInput, PostSocialCreateInput } from "./validations";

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
export type UserRecord = {
  id: string; name: string; email: string; role: string; active: boolean; createdAt: string;
  joventResponsable?: { rol: string; territori: string | null } | null;
};

export function useUsers() {
  return useQuery({
    queryKey: ["users"],
    queryFn: () => fetcher<UserRecord[]>("/api/users"),
  });
}

export interface MyPermissions {
  effective: Record<string, "NONE" | "VIEW" | "EDIT">;
  role: string;
}

/** Permisos efectius de l'usuari autenticat (per amagar controls al client). */
export function useMyPermissions() {
  return useQuery({
    queryKey: ["my-permissions"],
    queryFn: () => fetcher<MyPermissions>("/api/me/permissions"),
    staleTime: 60_000,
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

// Intervencions per mes
export function useIntervencionsByMonth(year: number, month: number) {
  return useQuery({
    queryKey: ["intervencions", "month", year, month],
    queryFn: () =>
      fetcher<PaginatedResponse<IntervencioWithRelations>>(
        `/api/intervencions?year=${year}&month=${month}&limit=200`
      ),
    staleTime: 60_000,
  });
}

// Parlament Persons
export function useParlamentPersons() {
  return useQuery({
    queryKey: ["parlament-persons"],
    queryFn: () => fetcher<{ id: string; nom: string; codiPersona: string; nomCerca: string; actiu: boolean }[]>("/api/parlament/persons"),
  });
}

export function useCreateParlamentPerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { nom: string; codiPersona: string; nomCerca?: string }) =>
      mutationFn("/api/parlament/persons", "POST", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["parlament-persons"] }),
  });
}

export function useDeleteParlamentPerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      mutationFn(`/api/parlament/persons/${id}`, "DELETE"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["parlament-persons"] }),
  });
}

// ─── Xarxes Socials ───────────────────────────────────────────────────────────

export function useComptesSocials() {
  return useQuery({
    queryKey: ["comptes-socials"],
    queryFn: () => fetcher<CompteSocialWithCounts[]>("/api/xarxes-socials/comptes"),
    staleTime: 2 * 60 * 1000,
  });
}

export function useCompteSocial(id: string) {
  return useQuery({
    queryKey: ["compte-social", id],
    queryFn: () => fetcher<CompteSocialWithCounts>(`/api/xarxes-socials/comptes/${id}`),
    enabled: !!id,
  });
}

export function useCreateCompteSocial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CompteSocialCreateInput) =>
      mutationFn<CompteSocialWithCounts>("/api/xarxes-socials/comptes", "POST", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["comptes-socials"] }),
  });
}

export function useDeleteCompteSocial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      mutationFn<{ success: boolean }>(`/api/xarxes-socials/comptes/${id}`, "DELETE"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["comptes-socials"] }),
  });
}

export function usePostsSocials(
  compteId: string,
  filters?: { esCritic?: boolean; sentiment?: string }
) {
  return useInfiniteQuery({
    queryKey: ["posts-socials", compteId, filters],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ compteId, limit: "20" });
      if (pageParam) params.set("cursor", pageParam as string);
      if (filters?.esCritic !== undefined) params.set("esCritic", String(filters.esCritic));
      if (filters?.sentiment) params.set("sentiment", filters.sentiment);
      return fetcher<PaginatedPostsResponse>(`/api/xarxes-socials/posts?${params}`);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: !!compteId,
    refetchInterval: (query) => {
      const pages = query.state.data?.pages;
      if (!pages) return false;
      const hasPending = pages.some((p) =>
        p.items.some(
          (i) => i.analisiEstat === "PENDENT" || i.analisiEstat === "PROCESSANT"
        )
      );
      return hasPending ? 4000 : false;
    },
  });
}

export function useCreatePostSocial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: PostSocialCreateInput) =>
      mutationFn<{ id: string }>("/api/xarxes-socials/posts", "POST", data),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["posts-socials", vars.compteId] });
      queryClient.invalidateQueries({ queryKey: ["comptes-socials"] });
    },
  });
}

export function useDeletePostSocial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      mutationFn<{ success: boolean }>(`/api/xarxes-socials/posts/${id}`, "DELETE"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["posts-socials"] }),
  });
}

export function useRetriggertAnalisi() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) =>
      mutationFn<{ queued: boolean }>(
        `/api/xarxes-socials/posts/${postId}/analisi`,
        "POST"
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["posts-socials"] }),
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

// Stats globals d'activitat
export function useActivitatStats() {
  return useQuery({
    queryKey: ["activitat-stats"],
    queryFn: () => fetcher<{ intervencions: number; propostes: number }>("/api/stats/activitat"),
    staleTime: 30 * 1000,
  });
}

// Propostes de Resolució
export function usePropostesResolucio(estat?: string) {
  return useInfiniteQuery({
    queryKey: ["propostes-resolucio", estat],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam);
      if (estat) params.set("estat", estat);
      params.set("limit", "20");
      return fetcher<PaginatedPropostesResponse>(`/api/propostes-resolucio?${params}`);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function usePropostaResolucio(id: string) {
  return useQuery({
    queryKey: ["proposta-resolucio", id],
    queryFn: () => fetcher<PropostaResolucioDetail>(`/api/propostes-resolucio/${id}`),
    enabled: !!id,
  });
}

export function useDeletePropostaResolucio() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => mutationFn<{ ok: boolean }>(`/api/propostes-resolucio/${id}`, "DELETE"),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["propostes-resolucio"] }); },
  });
}

// Municipi: Decrets d'Alcaldia
export function useMunicipiDecrets() {
  return useInfiniteQuery({
    queryKey: ["municipi-decrets"],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam);
      params.set("limit", "20");
      return fetcher<PaginatedMunicipiDecretsResponse>(`/api/municipi/decrets?${params}`);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useMunicipiDecret(id: string) {
  return useQuery({
    queryKey: ["municipi-decret", id],
    queryFn: () => fetcher<MunicipiDecretDetail>(`/api/municipi/decrets/${id}`),
    enabled: !!id,
  });
}

export function useDeleteMunicipiDecret() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => mutationFn<{ ok: boolean }>(`/api/municipi/decrets/${id}`, "DELETE"),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["municipi-decrets"] }); },
  });
}
