"use client";

/**
 * Dades dels grups municipals i regidors (pestanya «Grups municipals» i visor
 * de la transcripció). Una sola consulta per municipi: GET {apiBase}/plens/grups.
 */

import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import {
  REGIDOR_ROL_ORDRE,
  type AdscripcioInput,
  type CanviGrupInput,
  type GrupInput,
  type GrupMunicipal,
  type GrupsResponse,
  type ReatribuirInput,
  type Regidor,
  type RegidorInput,
  type RelleuInput,
  type RelleuResponse,
} from "@/lib/municipi-grups";
import { plensFetch } from "./usePlens";

/** Cos de POST/PATCH de regidors amb els camps de l'historial de l'acta. */
export type RegidorInputComplet = RegidorInput & {
  /** "YYYY-MM-DD" | null */
  dataAlta?: string | null;
  /** "YYYY-MM-DD" | null */
  dataBaixa?: string | null;
  motiuBaixa?: string | null;
  substitueixId?: string | null;
};

export function grupsKey(slug: string) {
  return ["municipi-plens-grups", slug] as const;
}

/** Grups i regidors del municipi. `apiBase` per defecte és el del context. */
export function useGrups(apiBase?: string) {
  const ctx = useMunicipi();
  const base = apiBase ?? ctx.apiBase;
  return useQuery({
    queryKey: grupsKey(ctx.slug),
    queryFn: () => plensFetch<GrupsResponse>(`${base}/plens/grups`),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

const collator = typeof Intl !== "undefined" ? new Intl.Collator("ca", { sensitivity: "base" }) : null;
export function comparaText(a: string, b: string): number {
  return collator ? collator.compare(a, b) : a.localeCompare(b);
}

/** Ordre de presentació dels regidors: rol, ordre manual i nom. */
export function comparaRegidors(a: Regidor, b: Regidor): number {
  return REGIDOR_ROL_ORDRE[a.rol] - REGIDOR_ROL_ORDRE[b.rol] || a.ordre - b.ordre || comparaText(a.nom, b.nom);
}

export function comparaGrups(a: GrupMunicipal, b: GrupMunicipal): number {
  return Number(b.actiu) - Number(a.actiu) || a.ordre - b.ordre || comparaText(a.nom, b.nom);
}

export interface GrupsIndex {
  grups: GrupMunicipal[];
  regidors: Regidor[];
  grupPerId: Map<string, GrupMunicipal>;
  regidorPerId: Map<string, Regidor>;
}

/** Índexs per id (els grups i regidors ja ordenats per a la presentació). */
export function useGrupsIndex(data: GrupsResponse | undefined): GrupsIndex {
  return useMemo(() => {
    const grups = [...(data?.grups ?? [])].sort(comparaGrups);
    const regidors = [...(data?.regidors ?? [])].sort(comparaRegidors);
    return {
      grups,
      regidors,
      grupPerId: new Map(grups.map((g) => [g.id, g])),
      regidorPerId: new Map(regidors.map((r) => [r.id, r])),
    };
  }, [data]);
}

/**
 * Refresca també les consultes dels plens (detall i estadístiques): un regidor
 * eliminat o canviat de grup afecta l'atribució i el color dels torns.
 */
function refrescaPlens(qc: QueryClient, slug: string) {
  qc.invalidateQueries({
    predicate: (q) => {
      const [k, s] = q.queryKey as unknown[];
      return typeof k === "string" && k.startsWith("municipi-ple") && k !== "municipi-plens-grups" && s === slug;
    },
  });
}

export function useGrupsMutacions() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const key = grupsKey(slug);

  const actualitza = (fn: (d: GrupsResponse) => GrupsResponse) =>
    qc.setQueryData<GrupsResponse>(key, (d) => (d ? fn(d) : d));
  const reconcilia = () => qc.invalidateQueries({ queryKey: key });

  const crearGrup = useMutation({
    mutationFn: (body: GrupInput) => plensFetch<GrupMunicipal>(`${apiBase}/plens/grups`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (g) => {
      actualitza((d) => ({ ...d, grups: [...d.grups, g] }));
      reconcilia();
    },
  });

  const editarGrup = useMutation({
    mutationFn: ({ id, ...body }: Partial<GrupInput> & { id: string }) =>
      plensFetch<GrupMunicipal>(`${apiBase}/plens/grups/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: (g) => {
      actualitza((d) => ({ ...d, grups: d.grups.map((x) => (x.id === g.id ? g : x)) }));
      reconcilia();
      refrescaPlens(qc, slug);
    },
  });

  const eliminarGrup = useMutation({
    mutationFn: (id: string) => plensFetch<{ ok: true }>(`${apiBase}/plens/grups/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      // Els membres queden sense grup
      actualitza((d) => ({
        grups: d.grups.filter((x) => x.id !== id),
        regidors: d.regidors.map((r) => (r.grupId === id ? { ...r, grupId: null } : r)),
      }));
      reconcilia();
      refrescaPlens(qc, slug);
    },
  });

  const crearRegidor = useMutation({
    mutationFn: (body: RegidorInputComplet) => plensFetch<Regidor>(`${apiBase}/plens/regidors`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (r) => {
      actualitza((d) => ({ ...d, regidors: [...d.regidors, r] }));
      reconcilia();
    },
  });

  const editarRegidor = useMutation({
    mutationFn: ({ id, ...body }: Partial<RegidorInputComplet> & { id: string }) =>
      plensFetch<Regidor>(`${apiBase}/plens/regidors/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: (r) => {
      actualitza((d) => ({ ...d, regidors: d.regidors.map((x) => (x.id === r.id ? r : x)) }));
      reconcilia();
      refrescaPlens(qc, slug);
    },
  });

  const eliminarRegidor = useMutation({
    mutationFn: (id: string) => plensFetch<{ ok: true }>(`${apiBase}/plens/regidors/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      actualitza((d) => ({ ...d, regidors: d.regidors.filter((x) => x.id !== id) }));
      reconcilia();
      refrescaPlens(qc, slug);
    },
  });

  const urlRegidor = (id: string, accio: string) => `${apiBase}/plens/regidors/${encodeURIComponent(id)}/${accio}`;
  /** Substitueix (o afegeix) regidors a la memòria cau i refresca-ho tot: l'atribució dels plens pot haver canviat. */
  const desaRegidors = (rs: Regidor[]) => {
    actualitza((d) => {
      const ids = new Set(rs.map((r) => r.id));
      const nous = rs.filter((r) => !d.regidors.some((x) => x.id === r.id));
      return { ...d, regidors: [...d.regidors.map((x) => (ids.has(x.id) ? rs.find((r) => r.id === x.id)! : x)), ...nous] };
    });
    reconcilia();
    refrescaPlens(qc, slug);
  };

  /** El regidor deixa l'acta i l'agafa un altre (nou o existent). */
  const relleu = useMutation({
    mutationFn: ({ id, ...body }: RelleuInput & { id: string }) =>
      plensFetch<RelleuResponse>(urlRegidor(id, "relleu"), { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (r) => desaRegidors(r.entrant ? [r.sortint, r.entrant] : [r.sortint]),
  });

  /** Canvi de grup / pas a no adscrit a partir d'una data. */
  const canviGrup = useMutation({
    mutationFn: ({ id, ...body }: CanviGrupInput & { id: string }) =>
      plensFetch<Regidor>(urlRegidor(id, "canvi-grup"), { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (r) => desaRegidors([r]),
  });

  /** Passa al regidor `id` els torns de `desDe` en plens anteriors a `finsData`. */
  const reatribuir = useMutation({
    mutationFn: ({ id, ...body }: ReatribuirInput & { id: string }) =>
      plensFetch<{ plens: number; segments: number }>(urlRegidor(id, "reatribuir"), { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => refrescaPlens(qc, slug),
  });

  /** Correcció manual de tot l'historial de grups. */
  const desaAdscripcions = useMutation({
    mutationFn: ({ id, adscripcions }: { id: string; adscripcions: AdscripcioInput[] }) =>
      plensFetch<Regidor>(urlRegidor(id, "adscripcions"), { method: "PUT", body: JSON.stringify({ adscripcions }) }),
    onSuccess: (r) => desaRegidors([r]),
  });

  return { crearGrup, editarGrup, eliminarGrup, crearRegidor, editarRegidor, eliminarRegidor, relleu, canviGrup, reatribuir, desaAdscripcions };
}
