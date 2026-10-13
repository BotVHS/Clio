"use client";

/**
 * Atles (client) — hooks de dades amb TanStack Query.
 *
 * - La geometria (public/maps) és estàtica i immutable: `staleTime: Infinity`.
 * - Les dades del mapa (/api/atles/mapa) porten totes les capes en un sol payload.
 * - Les mutacions d'implantació porten `revisio`; si el servidor respon 409 l'error
 *   és un AtlesApiError amb `esConflicte` i el missatge "Algú altre ho ha canviat…".
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ATLES_API,
  ATLES_GEOMETRIA,
  type AtlesAgregatsResposta,
  type AtlesCalendariResposta,
  type AtlesFitxaAmbit,
  type AtlesImplantacio,
  type AtlesImplantacioPatch,
  type AtlesMapaResposta,
  type AtlesNivellAgregat,
  type AtlesTaulaResposta,
} from "@/lib/atles-contracte";
import { atlesFetch, atlesPatch, AtlesApiError } from "./api";
import { indexaGeo, type GeoBarcelona, type GeoCatalunya } from "./geometria";

export const atlesKeys = {
  tot: ["atles"] as const,
  geo: ["atles", "geo", "catalunya"] as const,
  geoBcn: ["atles", "geo", "barcelona"] as const,
  mapa: (eleccio?: string | null) => ["atles", "mapa", eleccio ?? null] as const,
  taula: (ambit: string, tipus: string, eleccio?: string | null) => ["atles", "taula", ambit, tipus, eleccio ?? null] as const,
  agregats: (nivell: AtlesNivellAgregat, eleccio?: string | null) => ["atles", "agregats", nivell, eleccio ?? null] as const,
  ambit: (id: string) => ["atles", "ambit", id] as const,
  calendari: (eleccio?: string | null) => ["atles", "calendari", eleccio ?? null] as const,
};

const qs = (p: Record<string, string | null | undefined>) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : "";
};

/** No reintentis els errors de permís o de validació. */
const reintenta = (n: number, e: unknown) => !(e instanceof AtlesApiError && e.status >= 400 && e.status < 500) && n < 2;

export function useGeometria() {
  const q = useQuery({
    queryKey: atlesKeys.geo,
    queryFn: () => atlesFetch<GeoCatalunya>(ATLES_GEOMETRIA.catalunya),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 2,
  });
  return { ...q, index: q.data ? indexaGeo(q.data) : null };
}

/** Geometria de districtes i barris de Barcelona (només es carrega quan cal). */
export function useGeometriaBarcelona(enabled = true) {
  return useQuery({
    queryKey: atlesKeys.geoBcn,
    queryFn: () => atlesFetch<GeoBarcelona>(ATLES_GEOMETRIA.barcelona),
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
    retry: 2,
  });
}

export function useMapaDades(eleccio?: string | null) {
  return useQuery({
    queryKey: atlesKeys.mapa(eleccio),
    queryFn: () => atlesFetch<AtlesMapaResposta>(`${ATLES_API.mapa}${qs({ eleccio })}`),
    staleTime: 30_000,
    retry: reintenta,
  });
}

export function useTaula(opts: { ambit?: string; tipus?: "MUNICIPI" | "BARRI" | "TOTS"; eleccio?: string | null; enabled?: boolean } = {}) {
  const ambit = opts.ambit ?? "CAT";
  const tipus = opts.tipus ?? "MUNICIPI";
  return useQuery({
    queryKey: atlesKeys.taula(ambit, tipus, opts.eleccio),
    queryFn: () => atlesFetch<AtlesTaulaResposta>(`${ATLES_API.taula}${qs({ ambit, tipus, eleccio: opts.eleccio })}`),
    staleTime: 30_000,
    enabled: opts.enabled ?? true,
    retry: reintenta,
  });
}

export function useAgregats(nivell: AtlesNivellAgregat, opts: { eleccio?: string | null; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: atlesKeys.agregats(nivell, opts.eleccio),
    queryFn: () => atlesFetch<AtlesAgregatsResposta>(`${ATLES_API.agregats}${qs({ nivell, eleccio: opts.eleccio })}`),
    staleTime: 30_000,
    enabled: opts.enabled ?? true,
    retry: reintenta,
  });
}

/** Fitxa completa d'un àmbit (inclou `implantacio.revisio` per als PATCH). */
export function useFitxaAmbit(id: string | null | undefined, opts: { eleccio?: string | null } = {}) {
  return useQuery({
    queryKey: atlesKeys.ambit(id ?? ""),
    queryFn: () => atlesFetch<AtlesFitxaAmbit>(`${ATLES_API.ambit(id!)}${qs({ eleccio: opts.eleccio })}`),
    enabled: !!id,
    staleTime: 15_000,
    retry: reintenta,
  });
}

export function useCalendari(eleccio?: string | null, enabled = true) {
  return useQuery({
    queryKey: atlesKeys.calendari(eleccio),
    queryFn: () => atlesFetch<AtlesCalendariResposta>(`${ATLES_API.calendari}${qs({ eleccio })}`),
    staleTime: 5 * 60_000,
    enabled,
    retry: reintenta,
  });
}

/**
 * PATCH d'implantació (estat manual, prioritat, etiquetes…) amb `revisio`.
 * En acabar invalida el mapa, la taula, els agregats i la fitxa de l'àmbit.
 */
export function useActualitzaImplantacio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ambitId, patch }: { ambitId: string; patch: AtlesImplantacioPatch }) =>
      atlesPatch<AtlesImplantacio>(ATLES_API.implantacio(ambitId), patch),
    onSuccess: (_r, { ambitId }) => {
      invalidaDadesAtles(qc, ambitId);
    },
    onError: (e, { ambitId }) => {
      // En un conflicte, la fitxa local és vella: torna-la a carregar
      if (e instanceof AtlesApiError && e.esConflicte) qc.invalidateQueries({ queryKey: atlesKeys.ambit(ambitId) });
    },
  });
}

/** Invalida totes les vistes de dades de l'Atles (no la geometria). */
export function invalidaDadesAtles(qc: ReturnType<typeof useQueryClient>, ambitId?: string) {
  qc.invalidateQueries({ queryKey: ["atles", "mapa"] });
  qc.invalidateQueries({ queryKey: ["atles", "taula"] });
  qc.invalidateQueries({ queryKey: ["atles", "agregats"] });
  if (ambitId) qc.invalidateQueries({ queryKey: atlesKeys.ambit(ambitId) });
}

/**
 * Llegeix la revisió vigent d'un àmbit (GET de la fitxa) i aplica el PATCH. Per a les
 * accions en bloc o l'edició ràpida, on la fila no porta la revisió.
 */
export async function patchAmbRevisio(ambitId: string, patch: Omit<AtlesImplantacioPatch, "revisio">): Promise<AtlesImplantacio> {
  const fitxa = await atlesFetch<AtlesFitxaAmbit>(ATLES_API.ambit(ambitId));
  const revisio = fitxa.implantacio?.revisio ?? 0;
  return atlesPatch<AtlesImplantacio>(ATLES_API.implantacio(ambitId), { ...patch, revisio });
}
