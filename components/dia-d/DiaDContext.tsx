"use client";

/**
 * Context de l'elecció activa del Dia D a Clio: identificador, permisos efectius (diad.*)
 * i diccionari territorial compacte (vegueries, comarques i municipis) per posar noms als
 * codis INE sense carregar el JSON del servidor al client.
 */

import { createContext, useCallback, useContext, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { DIAD_RUTES, type EleccioDetall } from "@/lib/diad-contracte";
import { DiaDApiError, diadFetch } from "./api";

export type Nivell = "NONE" | "VIEW" | "EDIT";

export interface TerritoriDiaD {
  vegueries: { codi: string; nom: string }[];
  comarques: { codi: string; nom: string; vegueries: string[] }[];
  /** [ine, nom, comarcaCodi, vegueriaCodi, població] */
  municipis: [string, string, string, string, number | null][];
}

export interface DiaDContextValue {
  eleccioId: string;
  permisos: Record<string, Nivell>;
  territori: TerritoriDiaD;
}

const Ctx = createContext<DiaDContextValue | null>(null);

export function DiaDProvider({ value, children }: { value: DiaDContextValue; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const ORDRE: Record<Nivell, number> = { NONE: 0, VIEW: 1, EDIT: 2 };

export function useDiaD() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDiaD fora del mòdul Dia D");
  const { territori, permisos } = ctx;
  const idx = useMemo(() => {
    const mun = new Map(territori.municipis.map((m) => [m[0], m]));
    const com = new Map(territori.comarques.map((c) => [c.codi, c]));
    const veg = new Map(territori.vegueries.map((v) => [v.codi, v]));
    return { mun, com, veg };
  }, [territori]);
  const can = useCallback((clau: string, min: Exclude<Nivell, "NONE"> = "VIEW") => ORDRE[permisos[clau] ?? "NONE"] >= ORDRE[min], [permisos]);
  const nomMunicipi = useCallback((ine: string | null | undefined) => (ine ? idx.mun.get(ine)?.[1] ?? ine : "—"), [idx]);
  const nomComarca = useCallback((codi: string | null | undefined) => (codi ? idx.com.get(codi)?.nom ?? codi : "—"), [idx]);
  const nomVegueria = useCallback((codi: string | null | undefined) => (codi ? idx.veg.get(codi)?.nom ?? codi : "—"), [idx]);
  const municipi = useCallback((ine: string | null | undefined) => {
    const m = ine ? idx.mun.get(ine) : undefined;
    return m ? { ine: m[0], nom: m[1], comarcaCodi: m[2], vegueriaCodi: m[3], poblacio: m[4] } : null;
  }, [idx]);
  return { ...ctx, can, nomMunicipi, nomComarca, nomVegueria, municipi };
}

export function claus(eleccioId: string) {
  return {
    eleccio: ["diad", eleccioId, "eleccio"] as const,
    candidatures: ["diad", eleccioId, "candidatures"] as const,
    colegis: (p: object = {}) => ["diad", eleccioId, "colegis", p] as const,
    meses: (p: object = {}) => ["diad", eleccioId, "meses", p] as const,
    persones: (p: object = {}) => ["diad", eleccioId, "persones", p] as const,
    assignacions: (p: object = {}) => ["diad", eleccioId, "assignacions", p] as const,
    coordinacions: (p: object = {}) => ["diad", eleccioId, "coordinacions", p] as const,
    accessos: ["diad", eleccioId, "accessos"] as const,
    warroom: ["diad", eleccioId, "warroom"] as const,
    cua: (p: object = {}) => ["diad", eleccioId, "cua", p] as const,
    element: (kind: string, id: string) => ["diad", eleccioId, "element", kind, id] as const,
    fil: (kind: string, id: string) => ["diad", eleccioId, "fil", kind, id] as const,
    actes: (p: object = {}) => ["diad", eleccioId, "actes", p] as const,
    acta: (id: string) => ["diad", eleccioId, "acta", id] as const,
    resultats: (p: object = {}) => ["diad", eleccioId, "resultats", p] as const,
    missatges: ["diad", eleccioId, "missatges"] as const,
    coberturaCoord: ["diad", eleccioId, "cobertura-coord"] as const,
  };
}

/** Detall de l'elecció (comptadors, calendari, configuració). */
export function useEleccio() {
  const { eleccioId } = useDiaD();
  return useQuery({
    queryKey: claus(eleccioId).eleccio,
    queryFn: () => diadFetch<EleccioDetall>(DIAD_RUTES.eleccio(eleccioId)),
    staleTime: 30_000,
    retry: (n, err) => !(err instanceof DiaDApiError && (err.status === 404 || err.status === 403)) && n < 1,
  });
}
