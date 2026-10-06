"use client";

import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import type { EstadistiquesDecrets } from "./municipi-decrets-stats";
import type { ProgresIa } from "./municipi-decrets-ia-server";
import type {
  IntervencioWithRelations,
  IntervencioWithComissio,
  ComissioWithCounts,
  PaginatedResponse,
  SearchResponse,
  CompteSocialWithCounts,
  PostSocialWithCompte,
  PaginatedPostsResponse,
  PropostaResolucioDetail,
  PaginatedPropostesResponse,
  MunicipiDecretDetail,
  PaginatedMunicipiDecretsResponse,
  FiltresDecretsLlista,
  DiputacioDetail,
  DiputacioPressupostsResponse,
  PaginatedLicitacionsResponse,
  DiputacioRetribucionsResponse,
  DiputacioAgregatsResponse,
  PaginatedActesResponse,
  DiputacioActaDetail,
  DiputacioCarrec,
  DiputacioAgendaEntry,
  DiputacioIAQuery,
  DiputacioAnalisi,
} from "./types";
import type {
  CompteSocialCreateInput,
  PostSocialCreateInput,
  PostSocialFlagUpdateInput,
} from "./validations";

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
  mcpOnly: boolean;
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
    refetchInterval: (query) => {
      const estat = query.state.data?.syncEstat;
      return estat === "PENDENT" || estat === "PROCESSANT" ? 4000 : false;
    },
  });
}

export function useImportarPostsTwitter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (compteId: string) =>
      mutationFn<CompteSocialWithCounts>(`/api/xarxes-socials/comptes/${compteId}/importar`, "POST"),
    onSuccess: (_, compteId) => {
      queryClient.invalidateQueries({ queryKey: ["compte-social", compteId] });
      queryClient.invalidateQueries({ queryKey: ["posts-socials", compteId] });
    },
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

export function useUpdatePostFlags() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, data }: { postId: string; data: PostSocialFlagUpdateInput }) =>
      mutationFn<PostSocialWithCompte>(`/api/xarxes-socials/posts/${postId}`, "PATCH", data),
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

// Municipi: Decrets d'Alcaldia (sempre dins d'un espai municipal)

/** Filtres de la llista → paràmetres de GET /decrets (també els de l'esborrat massiu). */
export function paramsFiltresDecrets(filtres: FiltresDecretsLlista): Record<string, string> {
  const p: Record<string, string> = {};
  if (filtres.q) p.q = filtres.q;
  if (filtres.categories?.length) p.categoria = filtres.categories.join(",");
  if (filtres.iaEstat) p.iaEstat = filtres.iaEstat;
  if (filtres.alerta) p.alerta = "1";
  if (filtres.rellevanciaMin) p.rellevanciaMin = String(filtres.rellevanciaMin);
  if (filtres.desde) p.desde = filtres.desde;
  if (filtres.fins) p.fins = filtres.fins;
  return p;
}
export function useMunicipiDecrets(slug: string, filtres: FiltresDecretsLlista = {}) {
  return useInfiniteQuery({
    // El prefix ["municipi-decrets", slug] invalida totes les variants filtrades
    queryKey: ["municipi-decrets", slug, filtres],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams(paramsFiltresDecrets(filtres));
      if (pageParam) params.set("cursor", pageParam);
      params.set("limit", "20");
      return fetcher<PaginatedMunicipiDecretsResponse>(`/api/municipi/${encodeURIComponent(slug)}/decrets?${params}`);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useMunicipiDecret(slug: string, id: string) {
  return useQuery({
    queryKey: ["municipi-decret", slug, id],
    queryFn: () => fetcher<MunicipiDecretDetail>(`/api/municipi/${encodeURIComponent(slug)}/decrets/${id}`),
    enabled: !!id,
  });
}

/** Tauler de decrets (agregacions de l'anàlisi IA) */
export function useDecretsEstadistiques(slug: string, periode: { desde?: string; fins?: string } = {}) {
  return useQuery({
    queryKey: ["municipi-decrets-stats", slug, periode],
    queryFn: () => {
      const params = new URLSearchParams();
      if (periode.desde) params.set("desde", periode.desde);
      if (periode.fins) params.set("fins", periode.fins);
      return fetcher<EstadistiquesDecrets & { retallat: boolean }>(`/api/municipi/${encodeURIComponent(slug)}/decrets/estadistiques?${params}`);
    },
    staleTime: 30_000,
  });
}

/** Progrés de l'anàlisi IA (es refresca sol mentre hi ha decrets a la cua) */
export function useDecretsIaProgres(slug: string, enabled = true) {
  return useQuery({
    queryKey: ["municipi-decrets-ia", slug],
    queryFn: () => fetcher<ProgresIa>(`/api/municipi/${encodeURIComponent(slug)}/decrets/ia`),
    enabled,
    refetchInterval: (q) => {
      const d = q.state.data;
      return d && d.perEstat.PENDENT + d.perEstat.PROCESSANT > 0 ? 4000 : false;
    },
  });
}

export function useDeleteMunicipiDecret(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => mutationFn<{ ok: boolean }>(`/api/municipi/${encodeURIComponent(slug)}/decrets/${id}`, "DELETE"),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["municipi-decrets", slug] }); },
  });
}

// ─── Institucions: Diputacions ───────────────────────────────────────────────

export function useDiputacio(slug: string) {
  return useQuery({
    queryKey: ["diputacio", slug],
    queryFn: () => fetcher<DiputacioDetail>(`/api/institucions/diputacions/${slug}`),
    enabled: !!slug,
  });
}

export function useDiputacioPressupostos(slug: string, any?: number) {
  return useQuery({
    queryKey: ["diputacio-pressupostos", slug, any],
    queryFn: () => {
      const params = new URLSearchParams();
      if (any) params.set("any", String(any));
      return fetcher<DiputacioPressupostsResponse>(`/api/institucions/diputacions/${slug}/pressupostos?${params}`);
    },
    enabled: !!slug,
  });
}

export function useDiputacioLicitacions(slug: string, q?: string) {
  return useInfiniteQuery({
    queryKey: ["diputacio-licitacions", slug, q],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam);
      if (q) params.set("q", q);
      params.set("limit", "25");
      return fetcher<PaginatedLicitacionsResponse>(`/api/institucions/diputacions/${slug}/licitacions?${params}`);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: !!slug,
  });
}

export function useDiputacioRetribucions(slug: string, any?: number) {
  return useQuery({
    queryKey: ["diputacio-retribucions", slug, any],
    queryFn: () => {
      const params = new URLSearchParams();
      if (any) params.set("any", String(any));
      return fetcher<DiputacioRetribucionsResponse>(`/api/institucions/diputacions/${slug}/retribucions?${params}`);
    },
    enabled: !!slug,
  });
}

export function useDiputacioAgregats(slug: string) {
  return useQuery({
    queryKey: ["diputacio-agregats", slug],
    queryFn: () => fetcher<DiputacioAgregatsResponse>(`/api/institucions/diputacions/${slug}/agregats`),
    enabled: !!slug,
  });
}

export function useDiputacioActes(slug: string) {
  return useInfiniteQuery({
    queryKey: ["diputacio-actes", slug],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam);
      params.set("limit", "25");
      return fetcher<PaginatedActesResponse>(`/api/institucions/diputacions/${slug}/actes?${params}`);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: !!slug,
  });
}

export function useDiputacioActa(slug: string, id: string) {
  return useQuery({
    queryKey: ["diputacio-acta", slug, id],
    queryFn: () => fetcher<DiputacioActaDetail>(`/api/institucions/diputacions/${slug}/actes/${id}`),
    enabled: !!slug && !!id,
  });
}

export function useDiputacioComposicio(slug: string) {
  return useQuery({
    queryKey: ["diputacio-composicio", slug],
    queryFn: () => fetcher<{ items: DiputacioCarrec[] }>(`/api/institucions/diputacions/${slug}/composicio`),
    enabled: !!slug,
  });
}

export function useDiputacioCarrec(slug: string, id: string) {
  return useQuery({
    queryKey: ["diputacio-carrec", slug, id],
    queryFn: () => fetcher<DiputacioCarrec>(`/api/institucions/diputacions/${slug}/composicio/${id}`),
    enabled: !!slug && !!id,
  });
}

export function useCreateDiputacioCarrec(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      mutationFn<DiputacioCarrec>(`/api/institucions/diputacions/${slug}/composicio`, "POST", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["diputacio-composicio", slug] });
      queryClient.invalidateQueries({ queryKey: ["diputacio-agregats", slug] });
    },
  });
}

export function useUpdateDiputacioCarrec(slug: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      mutationFn<DiputacioCarrec>(`/api/institucions/diputacions/${slug}/composicio/${id}`, "PUT", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["diputacio-composicio", slug] }),
  });
}

export function useDeleteDiputacioCarrec(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      mutationFn<{ ok: boolean }>(`/api/institucions/diputacions/${slug}/composicio/${id}`, "DELETE"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["diputacio-composicio", slug] });
      queryClient.invalidateQueries({ queryKey: ["diputacio-agregats", slug] });
    },
  });
}

export function useDiputacioAgenda(slug: string) {
  return useQuery({
    queryKey: ["diputacio-agenda", slug],
    queryFn: () => fetcher<{ items: DiputacioAgendaEntry[]; editableManualment: boolean }>(
      `/api/institucions/diputacions/${slug}/agenda`
    ),
    enabled: !!slug,
  });
}

export function useDiputacioAgendaEntry(slug: string, id: string) {
  return useQuery({
    queryKey: ["diputacio-agenda-entry", slug, id],
    queryFn: async () => {
      const { items } = await fetcher<{ items: DiputacioAgendaEntry[] }>(`/api/institucions/diputacions/${slug}/agenda`);
      return items.find((i) => i.id === id) ?? null;
    },
    enabled: !!slug && !!id,
  });
}

export function useCreateDiputacioAgenda(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      mutationFn<DiputacioAgendaEntry>(`/api/institucions/diputacions/${slug}/agenda`, "POST", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["diputacio-agenda", slug] }),
  });
}

export function useUpdateDiputacioAgenda(slug: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      mutationFn<DiputacioAgendaEntry>(`/api/institucions/diputacions/${slug}/agenda/${id}`, "PUT", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["diputacio-agenda", slug] }),
  });
}

export function useDeleteDiputacioAgenda(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      mutationFn<{ ok: boolean }>(`/api/institucions/diputacions/${slug}/agenda/${id}`, "DELETE"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["diputacio-agenda", slug] }),
  });
}

export function useDiputacioIAHistorial(slug: string) {
  return useQuery({
    queryKey: ["diputacio-ia-historial", slug],
    queryFn: () => fetcher<{ items: DiputacioIAQuery[] }>(`/api/institucions/diputacions/${slug}/ia`),
    enabled: !!slug,
  });
}

export function usePreguntaDiputacioIA(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pregunta: string) =>
      mutationFn<{ resposta: string; fonts?: Array<{ n: number; titol: string; ruta: string; tipus: string }> }>(`/api/institucions/diputacions/${slug}/ia`, "POST", { pregunta }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["diputacio-ia-historial", slug] }),
  });
}

export function useDiputacioAnalisis(slug: string) {
  return useQuery({
    queryKey: ["diputacio-analisis", slug],
    queryFn: () => fetcher<{ items: DiputacioAnalisi[] }>(`/api/institucions/diputacions/${slug}/analisi`),
    enabled: !!slug,
  });
}

export function useGenerarDiputacioAnalisi(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (anyExercici: number) =>
      mutationFn<DiputacioAnalisi>(`/api/institucions/diputacions/${slug}/analisi`, "POST", { anyExercici }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["diputacio-analisis", slug] }),
  });
}

export function useSyncDiputacio() {
  return useMutation({
    mutationFn: (slug: string) =>
      mutationFn<{ ok: boolean; results: Record<string, unknown> }>(
        "/api/institucions/diputacions/sync", "POST", { slug }
      ),
  });
}
