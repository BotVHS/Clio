/**
 * Agregats purs (sense LLM) sobre les dades sincronitzades d'una diputació.
 * Alimenten el dashboard "Resum" (gràfics/KPIs) i el context estructurat que
 * es passa a la IA ("Pregunta a la IA" i "Detector de patrons") — mai
 * s'inventen xifres, sempre surten d'aquí.
 */

import { prisma } from "@/lib/prisma";

function toNum(v: unknown): number {
  if (v === null || v === undefined) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export interface PressupostPerAny {
  anyExercici: number;
  total: number;
}

export async function pressupostTotalPerAny(diputacioId: string): Promise<PressupostPerAny[]> {
  const rows = await prisma.diputacioPressupost.groupBy({
    by: ["anyExercici"],
    where: { diputacioId, classificacioTipus: "economica" },
    _sum: { import: true },
    orderBy: { anyExercici: "asc" },
  });
  return rows.map((r) => ({ anyExercici: r.anyExercici, total: toNum(r._sum.import) }));
}

export interface PressupostPerConcepte {
  concepte: string;
  import: number;
}

export async function pressupostPerConcepte(diputacioId: string, anyExercici: number, top = 8): Promise<PressupostPerConcepte[]> {
  const rows = await prisma.diputacioPressupost.findMany({
    where: { diputacioId, anyExercici, classificacioTipus: "economica" },
    orderBy: { import: "desc" },
    take: top,
  });
  return rows.map((r) => ({ concepte: r.concepte || r.classificacioCodi || "Sense classificar", import: toNum(r.import) }));
}

export interface LicitacionsStats {
  totalContractes: number;
  importTotal: number;
  topProveidors: { nom: string; import: number; nContractes: number }[];
  concentracioTop3Pct: number;
}

export async function licitacionsStats(diputacioId: string): Promise<LicitacionsStats> {
  const rows = await prisma.diputacioLicitacio.findMany({
    where: { diputacioId },
    select: { adjudicatari: true, importAdjudicacio: true },
  });

  const totalContractes = rows.length;
  const importTotal = rows.reduce((a, r) => a + toNum(r.importAdjudicacio), 0);

  const perProveidor = new Map<string, { import: number; n: number }>();
  for (const r of rows) {
    const nom = r.adjudicatari?.trim();
    if (!nom) continue;
    const cur = perProveidor.get(nom) ?? { import: 0, n: 0 };
    cur.import += toNum(r.importAdjudicacio);
    cur.n += 1;
    perProveidor.set(nom, cur);
  }

  const topProveidors = Array.from(perProveidor.entries())
    .map(([nom, v]) => ({ nom, import: v.import, nContractes: v.n }))
    .sort((a, b) => b.import - a.import)
    .slice(0, 8);

  const top3Import = topProveidors.slice(0, 3).reduce((a, p) => a + p.import, 0);
  const concentracioTop3Pct = importTotal > 0 ? Math.round((top3Import / importTotal) * 1000) / 10 : 0;

  return { totalContractes, importTotal, topProveidors, concentracioTop3Pct };
}

export interface RetribucioStats {
  any: number | null;
  mitjana: number;
  mediana: number;
  nCarrecs: number;
}

export async function retribucioStats(diputacioId: string): Promise<RetribucioStats> {
  const anyRow = await prisma.diputacioRetribucio.findFirst({
    where: { diputacioId },
    orderBy: { any: "desc" },
    select: { any: true },
  });
  if (!anyRow) return { any: null, mitjana: 0, mediana: 0, nCarrecs: 0 };

  const rows = await prisma.diputacioRetribucio.findMany({
    where: { diputacioId, any: anyRow.any },
    select: { importAnualBrut: true },
  });
  const imports = rows.map((r) => toNum(r.importAnualBrut)).filter((n) => n > 0).sort((a, b) => a - b);
  if (imports.length === 0) return { any: anyRow.any, mitjana: 0, mediana: 0, nCarrecs: rows.length };

  const mitjana = imports.reduce((a, n) => a + n, 0) / imports.length;
  const mid = Math.floor(imports.length / 2);
  const mediana = imports.length % 2 === 0 ? (imports[mid - 1] + imports[mid]) / 2 : imports[mid];

  return { any: anyRow.any, mitjana: Math.round(mitjana), mediana: Math.round(mediana), nCarrecs: rows.length };
}

export interface DiputacioAgregats {
  pressupostPerAny: PressupostPerAny[];
  pressupostPerConcepte: PressupostPerConcepte[];
  licitacions: LicitacionsStats;
  retribucions: RetribucioStats;
  nCarrecsComposicio: number;
}

/** Tots els agregats d'una diputació en una sola crida — usat pel dashboard i per la IA. */
export async function diputacioAgregats(diputacioId: string): Promise<DiputacioAgregats> {
  const pressupostPerAny = await pressupostTotalPerAny(diputacioId);
  const darrerAny = pressupostPerAny[pressupostPerAny.length - 1]?.anyExercici;

  const [perConcepte, licitacions, retribucions, nCarrecsComposicio] = await Promise.all([
    darrerAny ? pressupostPerConcepte(diputacioId, darrerAny) : Promise.resolve([]),
    licitacionsStats(diputacioId),
    retribucioStats(diputacioId),
    prisma.diputacioCarrec.count({ where: { diputacioId, actiu: true } }),
  ]);

  return {
    pressupostPerAny,
    pressupostPerConcepte: perConcepte,
    licitacions,
    retribucions,
    nCarrecsComposicio,
  };
}
