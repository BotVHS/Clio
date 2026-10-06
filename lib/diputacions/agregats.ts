/**
 * Agregats purs (sense LLM) sobre les dades sincronitzades d'una institució.
 * Alimenten el dashboard «Resum», la comparativa entre institucions, els
 * rànquings i el context de la IA — mai s'inventen xifres, sempre surten d'aquí.
 *
 * Totals de pressupost: només nivell 1 (capítols) de la classificació
 * econòmica de despeses, per no sumar diversos nivells de la mateixa partida.
 */

import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";

function toNum(v: unknown): number {
  if (v === null || v === undefined) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Filtre SQL de contractes que compten com a adjudicats (PSCP adjudicat/formalitzat/en execució + RPC menors). */
export const WHERE_ADJUDICAT: Prisma.DiputacioLicitacioWhereInput = {
  OR: [
    { font: "PSCP", estat: { in: ["Adjudicació", "Formalització", "Execució"] } },
    { font: "RPC", estat: "menor" },
  ],
};

export interface PressupostPerAny {
  anyExercici: number;
  total: number;
  liquidat?: number | null;
}

export async function pressupostTotalPerAny(diputacioId: string): Promise<PressupostPerAny[]> {
  const rows = await prisma.diputacioPressupost.groupBy({
    by: ["anyExercici", "fase"],
    where: { diputacioId, classificacioTipus: "economica", tipusPartida: "D", nivell: 1 },
    _sum: { import: true },
    orderBy: { anyExercici: "asc" },
  });
  const perAny = new Map<number, PressupostPerAny>();
  for (const r of rows) {
    const cur = perAny.get(r.anyExercici) ?? { anyExercici: r.anyExercici, total: 0, liquidat: null };
    if (r.fase === "LIQUIDAT") cur.liquidat = toNum(r._sum.import);
    else cur.total = toNum(r._sum.import);
    perAny.set(r.anyExercici, cur);
  }
  return Array.from(perAny.values()).filter((p) => p.total > 0 || (p.liquidat ?? 0) > 0).sort((a, b) => a.anyExercici - b.anyExercici);
}

export interface PressupostPerConcepte {
  concepte: string;
  import: number;
}

/** Despesa per política (classificació per programes, nivell 2) de l'any aprovat. */
export async function pressupostPerConcepte(diputacioId: string, anyExercici: number, top = 8): Promise<PressupostPerConcepte[]> {
  const rows = await prisma.diputacioPressupost.findMany({
    where: { diputacioId, anyExercici, fase: "APROVAT", tipusPartida: "D", classificacioTipus: "funcional", nivell: 2 },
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
  menors: { n: number; import: number };
  unaOferta: number;
}

export async function licitacionsStats(diputacioId: string, desDe?: Date): Promise<LicitacionsStats> {
  const where: Prisma.DiputacioLicitacioWhereInput = { diputacioId, ...WHERE_ADJUDICAT, ...(desDe ? { dataAdjudicacio: { gte: desDe } } : {}) };
  const [agg, menors, unaOferta, top] = await Promise.all([
    prisma.diputacioLicitacio.aggregate({ where, _count: true, _sum: { importAdjudicacio: true } }),
    prisma.diputacioLicitacio.aggregate({ where: { ...where, font: "RPC", estat: "menor" }, _count: true, _sum: { importAdjudicacio: true } }),
    prisma.diputacioLicitacio.count({ where: { ...where, ofertesRebudes: 1 } }),
    prisma.diputacioLicitacio.groupBy({
      by: ["adjudicatari"],
      where: { ...where, adjudicatari: { not: null } },
      _sum: { importAdjudicacio: true },
      _count: true,
      orderBy: { _sum: { importAdjudicacio: "desc" } },
      take: 10,
    }),
  ]);
  const importTotal = toNum(agg._sum.importAdjudicacio);
  const topProveidors = top.map((t) => ({ nom: t.adjudicatari ?? "—", import: toNum(t._sum.importAdjudicacio), nContractes: t._count }));
  const top3Import = topProveidors.slice(0, 3).reduce((a, p) => a + p.import, 0);
  return {
    totalContractes: agg._count,
    importTotal,
    topProveidors,
    concentracioTop3Pct: importTotal > 0 ? Math.round((top3Import / importTotal) * 1000) / 10 : 0,
    menors: { n: menors._count, import: toNum(menors._sum.importAdjudicacio) },
    unaOferta,
  };
}

export interface RetribucioStats {
  any: number | null;
  mitjana: number;
  mediana: number;
  nCarrecs: number;
  maxim: { nom: string; import: number } | null;
  total: number;
}

export async function retribucioStats(diputacioId: string): Promise<RetribucioStats> {
  const anyRow = await prisma.diputacioRetribucio.findFirst({ where: { diputacioId }, orderBy: { any: "desc" }, select: { any: true } });
  if (!anyRow) return { any: null, mitjana: 0, mediana: 0, nCarrecs: 0, maxim: null, total: 0 };
  const rows = await prisma.diputacioRetribucio.findMany({ where: { diputacioId, any: anyRow.any, tipus: "ELECTE" }, select: { nom: true, importAnualBrut: true } });
  const amb = rows.map((r) => ({ nom: r.nom, import: toNum(r.importAnualBrut) })).filter((r) => r.import > 0).sort((a, b) => a.import - b.import);
  if (amb.length === 0) return { any: anyRow.any, mitjana: 0, mediana: 0, nCarrecs: rows.length, maxim: null, total: 0 };
  const total = amb.reduce((a, r) => a + r.import, 0);
  const mid = Math.floor(amb.length / 2);
  const mediana = amb.length % 2 === 0 ? (amb[mid - 1].import + amb[mid].import) / 2 : amb[mid].import;
  return { any: anyRow.any, mitjana: Math.round(total / amb.length), mediana: Math.round(mediana), nCarrecs: rows.length, maxim: amb[amb.length - 1], total: Math.round(total) };
}

export interface SubvencionsStats {
  n: number;
  import: number;
  topBeneficiaris: { nom: string; import: number; n: number }[];
  perAny: { any: number; import: number; n: number }[];
}

export async function subvencionsStats(diputacioId: string): Promise<SubvencionsStats> {
  const [agg, top, perAny] = await Promise.all([
    prisma.diputacioSubvencio.aggregate({ where: { diputacioId }, _count: true, _sum: { import: true } }),
    prisma.diputacioSubvencio.groupBy({
      by: ["beneficiari"],
      where: { diputacioId, beneficiari: { not: null } },
      _sum: { import: true },
      _count: true,
      orderBy: { _sum: { import: "desc" } },
      take: 10,
    }),
    prisma.diputacioSubvencio.groupBy({ by: ["any"], where: { diputacioId, any: { not: null } }, _sum: { import: true }, _count: true, orderBy: { any: "asc" } }),
  ]);
  return {
    n: agg._count,
    import: toNum(agg._sum.import),
    topBeneficiaris: top.map((t) => ({ nom: t.beneficiari ?? "—", import: toNum(t._sum.import), n: t._count })),
    perAny: perAny.map((p) => ({ any: p.any!, import: toNum(p._sum.import), n: p._count })),
  };
}

export interface DiputacioAgregats {
  pressupostPerAny: PressupostPerAny[];
  pressupostPerConcepte: PressupostPerConcepte[];
  licitacions: LicitacionsStats;
  retribucions: RetribucioStats;
  subvencions: SubvencionsStats;
  convenis: { n: number; aportacio: number };
  deute: { any: number; deuteViu: number }[];
  alertes: { total: number; alta: number; mitjana: number; noves: number };
  actes: { n: number; ambText: number; analitzades: number };
  nCarrecsComposicio: number;
}

/** Tots els agregats d'una institució en una sola crida — usat pel dashboard, la comparativa i la IA. */
export async function diputacioAgregats(diputacioId: string): Promise<DiputacioAgregats> {
  const pressupostPerAny = await pressupostTotalPerAny(diputacioId);
  const darrerAny = [...pressupostPerAny].reverse().find((p) => p.total > 0)?.anyExercici;

  const [perConcepte, licitacions, retribucions, subvencions, convenis, deute, alertesPerSev, alertesNoves, actes, actesText, actesIa, nCarrecsComposicio] = await Promise.all([
    darrerAny ? pressupostPerConcepte(diputacioId, darrerAny) : Promise.resolve([]),
    licitacionsStats(diputacioId),
    retribucioStats(diputacioId),
    subvencionsStats(diputacioId),
    prisma.diputacioConveni.aggregate({ where: { diputacioId }, _count: true, _sum: { aportacio: true } }),
    prisma.diputacioDeute.findMany({ where: { diputacioId }, orderBy: { any: "asc" }, select: { any: true, deuteViu: true } }),
    prisma.institucioAlerta.groupBy({ by: ["severitat"], where: { diputacioId, estat: { not: "DESCARTADA" } }, _count: true }),
    prisma.institucioAlerta.count({ where: { diputacioId, estat: "NOVA" } }),
    prisma.diputacioActa.count({ where: { diputacioId } }),
    prisma.diputacioActa.count({ where: { diputacioId, textExtret: { not: null } } }),
    prisma.diputacioActa.count({ where: { diputacioId, iaAt: { not: null } } }),
    prisma.diputacioCarrec.count({ where: { diputacioId, actiu: true } }),
  ]);
  const sev = (s: string) => alertesPerSev.find((a) => a.severitat === s)?._count ?? 0;
  return {
    pressupostPerAny,
    pressupostPerConcepte: perConcepte,
    licitacions,
    retribucions,
    subvencions,
    convenis: { n: convenis._count, aportacio: toNum(convenis._sum.aportacio) },
    deute: deute.map((d) => ({ any: d.any, deuteViu: toNum(d.deuteViu) })),
    alertes: { total: alertesPerSev.reduce((a, s) => a + s._count, 0), alta: sev("ALTA"), mitjana: sev("MITJANA"), noves: alertesNoves },
    actes: { n: actes, ambText: actesText, analitzades: actesIa },
    nCarrecsComposicio,
  };
}
