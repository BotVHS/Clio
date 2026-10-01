"use client";

/** Tipus i ajudes compartides per les seccions de la pestanya «Estadístiques». */

import { useQuery } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import type { PlensEstadistiquesDataset } from "@/lib/municipi-grups";
import {
  CLAU_NO_ID,
  GRUP_NO_ID,
  etiquetaGrup,
  type ContextEstadistiques,
  type Estadistiques,
  type FiltreEstadistiques,
  type GrupInfo,
  type PleStats,
} from "@/lib/municipi-plens-stats";
import type { ItemLlegenda, Segment } from "./charts";
import { plensFetch } from "../usePlens";
import { formatData } from "../ui";

export function useEstadistiquesDataset() {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: ["municipi-plens-estadistiques", slug],
    queryFn: () => plensFetch<PlensEstadistiquesDataset>(`${apiBase}/plens/estadistiques`),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

export interface SeccioProps {
  st: Estadistiques;
  dataset: PlensEstadistiquesDataset;
  basePath: string;
  filtre: FiltreEstadistiques;
  setFiltre: (f: FiltreEstadistiques) => void;
}

export function infoGrup(ctx: ContextEstadistiques, clau: string): GrupInfo {
  return ctx.grupPerClau.get(clau) ?? GRUP_NO_ID;
}

export function nomRegidor(ctx: ContextEstadistiques, id: string | null): string {
  if (!id) return "No identificat";
  return ctx.regidorPerId.get(id)?.nom ?? "Regidor eliminat";
}

export function nomCurtGrup(ctx: ContextEstadistiques, clau: string): string {
  return etiquetaGrup(infoGrup(ctx, clau));
}

/** Segments per grup (ordre del context, no identificat al final). */
export function segmentsGrups(ctx: ContextEstadistiques, perGrup: Record<string, number>): Segment[] {
  const out: Segment[] = ctx.grups
    .filter((g) => (perGrup[g.clau] ?? 0) > 0)
    .map((g) => ({ key: g.clau, label: etiquetaGrup(g), value: perGrup[g.clau], color: g.color }));
  if ((perGrup[CLAU_NO_ID] ?? 0) > 0) out.push({ key: CLAU_NO_ID, label: GRUP_NO_ID.nom, value: perGrup[CLAU_NO_ID], color: GRUP_NO_ID.color, ratllat: true });
  return out;
}

export function etiquetaPleCurta(p: Pick<PleStats, "data" | "ple">): string {
  return p.data ? formatData(p.data, { day: "numeric", month: "short", year: "2-digit" }) : (p.ple.titol ?? "Sense data").slice(0, 14);
}

export function etiquetaPle(p: Pick<PleStats, "data" | "ple">): string {
  const data = p.data ? formatData(p.data) : "Sense data";
  return p.ple.titol ? `${data} · ${p.ple.titol}` : data;
}

/** Minuts arrodonits: "12 min", per a etiquetes curtes de gràfics. */
export function minuts(segons: number): string {
  const m = segons / 60;
  if (m >= 100) return `${Math.round(m / 60)} h`;
  return m >= 1 ? `${Math.round(m)}′` : `${Math.round(segons)}″`;
}

/** Llegenda dels grups amb temps al conjunt filtrat (+ no identificat). */
export function llegendaGrups(st: Estadistiques): ItemLlegenda[] {
  const items: ItemLlegenda[] = st.grups.filter((g) => g.segons > 0).map((g) => ({ key: g.info.clau, label: etiquetaGrup(g.info), color: g.info.color }));
  if (st.noIdentificat.segons > 0) items.push({ key: CLAU_NO_ID, label: GRUP_NO_ID.nom, color: GRUP_NO_ID.color, ratllat: true });
  return items;
}
