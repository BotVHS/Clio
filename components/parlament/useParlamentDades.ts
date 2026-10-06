"use client";

/**
 * Consultes compartides de l'espai parlamentari (react-query): el resum de
 * l'espai i la composició vigent. Les fan servir la capçalera del mòdul i
 * l'Inici; ComposicioApp actualitza la cache de la composició quan la recarrega.
 */

import { useQuery } from "@tanstack/react-query";
import type { ComposicioData } from "./composicio/tipus";

export interface DetallEspai {
  espai: { descripcio: string | null };
  resum: {
    membres: Record<string, number>;
    tasquesObertes: number | null;
    sprintActiu: { id: string; nom: string; dataFi: string | null } | null;
  };
}

export function useEspaiResum(apiBase: string) {
  return useQuery({
    queryKey: ["parlament-espai", apiBase],
    queryFn: async (): Promise<DetallEspai> => {
      const r = await fetch(apiBase, { cache: "no-store" });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      return r.json();
    },
  });
}

export function useComposicio(apiBase: string, enabled: boolean) {
  return useQuery({
    queryKey: ["parlament-composicio", apiBase],
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<ComposicioData> => {
      const r = await fetch(`${apiBase}/composicio`, { cache: "no-store" });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      return r.json();
    },
  });
}
