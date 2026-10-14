"use client";

/**
 * Altaveu Imatge — hooks de dades (react-query) de la llista i l'editor.
 * Claus: ["altaveu", "imatge", …]. Contracte de l'API: lib/imatge/api.ts.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { altaveuFetch } from "@/components/altaveu/useAltaveu";
import { useAmbitAltaveu } from "@/components/altaveu/AltaveuApp";
import type { CrearProjecteImatge, DesaProjecteImatge, DesaProjecteImatgeResponse, LlistaProjectesImatgeResponse, ProjecteImatgeDetall } from "@/lib/imatge/api";

export const clausImatge = {
  tot: () => ["altaveu", "imatge"] as const,
  projectes: () => ["altaveu", "imatge", "projectes"] as const,
  projecte: (id: string) => ["altaveu", "imatge", "projecte", id] as const,
};

export function useProjectesImatge(f: { ambit?: string; q?: string; estat?: "ARXIVAT" } = {}) {
  const a = useAmbitAltaveu();
  const ambit = a.espai ? `mun:${a.espai.slug}` : f.ambit;
  const p = new URLSearchParams();
  if (ambit) p.set("ambit", ambit);
  if (f.q) p.set("q", f.q);
  if (f.estat) p.set("estat", f.estat);
  const s = p.toString();
  return useQuery({
    queryKey: [...clausImatge.projectes(), s],
    queryFn: () => altaveuFetch<LlistaProjectesImatgeResponse>(`/api/altaveu/imatge/projectes${s ? `?${s}` : ""}`),
    staleTime: 5_000,
    placeholderData: (prev) => prev,
  });
}

export function useProjecteImatge(id: string | null) {
  return useQuery({
    queryKey: clausImatge.projecte(id ?? ""),
    queryFn: () => altaveuFetch<ProjecteImatgeDetall>(`/api/altaveu/imatge/projectes/${encodeURIComponent(id!)}`),
    enabled: !!id,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function useCreaProjecteImatge() {
  const qc = useQueryClient();
  const a = useAmbitAltaveu();
  return useMutation({
    mutationFn: (b: CrearProjecteImatge) =>
      altaveuFetch<ProjecteImatgeDetall>("/api/altaveu/imatge/projectes", { method: "POST", body: JSON.stringify({ ...(a.espai ? { espaiSlug: a.espai.slug } : {}), ...b }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: clausImatge.projectes() }),
  });
}

export function useDesaProjecteImatge(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: DesaProjecteImatge) => altaveuFetch<DesaProjecteImatgeResponse>(`/api/altaveu/imatge/projectes/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(b) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: clausImatge.projectes() }),
  });
}
