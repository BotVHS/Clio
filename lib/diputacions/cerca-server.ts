/**
 * Cerca universal d'Institucions: híbrida (text + semàntica) a Meilisearch, amb
 * facetes; si Meilisearch no està disponible, recurs a Postgres (text literal
 * sobre les taules principals). NOMÉS servidor.
 */

import { prisma } from "@/lib/prisma";
import { generateEmbedding } from "@/lib/embeddings";
import { logger } from "@/lib/logger";
import {
  EMBEDDER_INSTITUCIONS, FACETES, docActaFallback, filtreMeiliInstitucions,
  docAgenda, docConveni, docLicitacio, docRetribucio, docSubvencio,
  type DocInstitucio, type FiltresCercaInstitucions, type InstitucioRef, type TipusDoc,
} from "./cerca-core";
import { detectaVectors, indexInstitucions, meiliDisponible } from "./cerca-index";

export type ModeCerca = "hibrid" | "text" | "semantic";
export type OrdreCerca = "rellevancia" | "data" | "import";

export interface ParamsCerca {
  q: string;
  filtres: FiltresCercaInstitucions;
  mode?: ModeCerca;
  ordre?: OrdreCerca;
  limit?: number;
  offset?: number;
}

export interface ResultatCercaInst extends Omit<DocInstitucio, "_vectors"> {
  ressaltat: { titol: string | null; text: string | null };
  puntuacio: number | null;
}

export interface RespostaCercaInst {
  resultats: ResultatCercaInst[];
  total: number;
  facetes: Record<string, Record<string, number>>;
  motor: "meilisearch" | "postgres";
  hibrida: boolean;
  avis: string | null;
  ms: number;
}

export async function cercaInstitucions(p: ParamsCerca): Promise<RespostaCercaInst> {
  const t0 = Date.now();
  const limit = Math.min(Math.max(p.limit ?? 30, 1), 100);
  const offset = Math.max(p.offset ?? 0, 0);
  if (await meiliDisponible()) {
    try {
      return await cercaMeili(p, limit, offset, t0);
    } catch (err) {
      logger.warn({ err: String(err) }, "[institucions-cerca] Meilisearch ha fallat; recurs a Postgres");
    }
  }
  return cercaPostgres(p, limit, offset, t0);
}

async function cercaMeili(p: ParamsCerca, limit: number, offset: number, t0: number): Promise<RespostaCercaInst> {
  const mode = p.mode ?? "hibrid";
  let vector: number[] | null = null;
  let avis: string | null = null;
  if (mode !== "text" && p.q.trim()) {
    const v = await detectaVectors();
    if (v.vectors) {
      vector = await generateEmbedding(p.q).catch(() => null);
      if (!vector) avis = "No s'ha pogut calcular l'embedding de la consulta: només cerca de text.";
    } else {
      avis = "L'índex encara no té vectors (botó «Generar embeddings» a la Configuració): només cerca de text.";
    }
  }
  const sort = p.ordre === "data" ? ["data:desc"] : p.ordre === "import" ? ["import:desc"] : undefined;
  const hibrida = !!vector;
  const res = await indexInstitucions().search(mode === "semantic" && hibrida ? "" : p.q, {
    filter: filtreMeiliInstitucions(p.filtres) ?? undefined,
    limit,
    offset,
    facets: [...FACETES],
    sort,
    attributesToRetrieve: ["*"],
    attributesToHighlight: ["titol", "text"],
    attributesToCrop: ["text"],
    cropLength: 60,
    cropMarker: "…",
    highlightPreTag: "<mark>",
    highlightPostTag: "</mark>",
    showRankingScore: true,
    // «Només text»: totes les paraules han d'aparèixer; híbrida: més permissiva
    matchingStrategy: mode === "text" ? "all" : "last",
    ...(hibrida ? { vector: vector!, hybrid: { embedder: EMBEDDER_INSTITUCIONS, semanticRatio: mode === "semantic" ? 1 : 0.5 } } : {}),
  });
  const resultats = (res.hits as unknown as Array<DocInstitucio & { _formatted?: Partial<Record<string, string>>; _rankingScore?: number }>).map((h) => {
    const { _vectors: _v, _formatted, _rankingScore, ...doc } = h as DocInstitucio & { _formatted?: Partial<Record<string, string>>; _rankingScore?: number };
    return { ...doc, ressaltat: { titol: _formatted?.titol ?? null, text: _formatted?.text ?? null }, puntuacio: _rankingScore ?? null };
  });
  return {
    resultats,
    total: res.estimatedTotalHits ?? (res as { totalHits?: number }).totalHits ?? resultats.length,
    facetes: (res.facetDistribution ?? {}) as Record<string, Record<string, number>>,
    motor: "meilisearch",
    hibrida,
    avis,
    ms: Date.now() - t0,
  };
}

// ─── Recurs: Postgres ────────────────────────────────────────────────────────

function dataRang(f: FiltresCercaInstitucions) {
  const gte = f.desDe ? new Date(`${f.desDe.slice(0, 10)}T00:00:00Z`) : undefined;
  const lte = f.finsA ? new Date(`${f.finsA.slice(0, 10)}T23:59:59Z`) : undefined;
  return gte || lte ? { ...(gte && !Number.isNaN(gte.getTime()) ? { gte } : {}), ...(lte && !Number.isNaN(lte.getTime()) ? { lte } : {}) } : undefined;
}

function importRang(f: FiltresCercaInstitucions) {
  if (f.importMin == null && f.importMax == null) return undefined;
  return { ...(f.importMin != null ? { gte: f.importMin } : {}), ...(f.importMax != null ? { lte: f.importMax } : {}) };
}

async function cercaPostgres(p: ParamsCerca, limit: number, offset: number, t0: number): Promise<RespostaCercaInst> {
  const f = p.filtres;
  const institucions = await prisma.diputacio.findMany({
    where: { ...(f.institucions?.length ? { slug: { in: f.institucions } } : {}), ...(f.tipusInstitucio?.length ? { tipus: { in: f.tipusInstitucio } } : {}) },
    select: { id: true, slug: true, nom: true, tipus: true },
  });
  const perId = new Map<string, InstitucioRef>(institucions.map((i) => [i.id, i]));
  const ids = institucions.map((i) => i.id);
  const q = p.q.trim();
  const ci = (v: string) => ({ contains: v, mode: "insensitive" as const });
  const vol = (t: TipusDoc) => !f.tipus?.length || f.tipus.includes(t);
  const data = dataRang(f);
  const imp = importRang(f);
  const take = offset + limit;
  const docs: DocInstitucio[] = [];
  const facetaTipus: Record<string, number> = {};

  if (vol("licitacio")) {
    const where = {
      diputacioId: { in: ids },
      ...(q ? { OR: [{ objecte: ci(q) }, { adjudicatari: ci(q) }, { expedient: ci(q) }, { nifAdjudicatari: ci(q) }] } : {}),
      ...(data ? { dataAdjudicacio: data } : {}),
      ...(imp ? { importAdjudicacio: imp } : {}),
      ...(f.entitat ? { adjudicatari: f.entitat } : {}),
      ...(f.procediment ? { procediment: f.procediment } : {}),
    };
    const [rows, n] = await Promise.all([
      prisma.diputacioLicitacio.findMany({ where, take, orderBy: p.ordre === "import" ? { importAdjudicacio: "desc" } : { dataAdjudicacio: "desc" } }),
      prisma.diputacioLicitacio.count({ where }),
    ]);
    facetaTipus.licitacio = n;
    docs.push(...rows.map((r) => docLicitacio(perId.get(r.diputacioId)!, r)));
  }
  if (vol("subvencio")) {
    const where = {
      diputacioId: { in: ids },
      ...(q ? { OR: [{ convocatoria: ci(q) }, { objecte: ci(q) }, { beneficiari: ci(q) }, { nifBeneficiari: ci(q) }] } : {}),
      ...(data ? { dataConcessio: data } : {}),
      ...(imp ? { import: imp } : {}),
      ...(f.entitat ? { beneficiari: f.entitat } : {}),
    };
    const [rows, n] = await Promise.all([
      prisma.diputacioSubvencio.findMany({ where, take, orderBy: p.ordre === "import" ? { import: "desc" } : { dataConcessio: "desc" } }),
      prisma.diputacioSubvencio.count({ where }),
    ]);
    facetaTipus.subvencio = n;
    docs.push(...rows.map((r) => docSubvencio(perId.get(r.diputacioId)!, r)));
  }
  if (vol("conveni")) {
    const where = { diputacioId: { in: ids }, ...(q ? { OR: [{ titol: ci(q) }, { objecte: ci(q) }, { signants: ci(q) }] } : {}), ...(data ? { dataSignatura: data } : {}) };
    const [rows, n] = await Promise.all([prisma.diputacioConveni.findMany({ where, take, orderBy: { dataSignatura: "desc" } }), prisma.diputacioConveni.count({ where })]);
    facetaTipus.conveni = n;
    docs.push(...rows.map((r) => docConveni(perId.get(r.diputacioId)!, r)));
  }
  if (vol("acta")) {
    const where = { diputacioId: { in: ids }, ...(q ? { OR: [{ titol: ci(q) }, { textExtret: ci(q) }, { resum: ci(q) }] } : {}), ...(data ? { data } : {}) };
    const [rows, n] = await Promise.all([
      prisma.diputacioActa.findMany({ where, take, orderBy: { data: "desc" }, select: { id: true, diputacioId: true, titol: true, organ: true, tipusDocument: true, data: true, resum: true, pdfUrl: true, textExtret: true } }),
      prisma.diputacioActa.count({ where }),
    ]);
    facetaTipus.acta = n;
    docs.push(...rows.map((r) => docActaFallback(perId.get(r.diputacioId)!, r, q)));
  }
  if (vol("retribucio")) {
    const where = { diputacioId: { in: ids }, ...(q ? { OR: [{ nom: ci(q) }, { carrec: ci(q) }, { grupPolitic: ci(q) }] } : {}), ...(f.persona ? { nom: f.persona } : {}) };
    const [rows, n] = await Promise.all([prisma.diputacioRetribucio.findMany({ where, take, orderBy: { importAnualBrut: "desc" } }), prisma.diputacioRetribucio.count({ where })]);
    facetaTipus.retribucio = n;
    docs.push(...rows.map((r) => docRetribucio(perId.get(r.diputacioId)!, r)));
  }
  if (vol("agenda")) {
    const where = { diputacioId: { in: ids }, ...(q ? { OR: [{ activitat: ci(q) }, { persona: ci(q) }, { lloc: ci(q) }] } : {}), ...(data ? { data } : {}), ...(f.persona ? { persona: f.persona } : {}) };
    const [rows, n] = await Promise.all([prisma.diputacioAgendaEntry.findMany({ where, take, orderBy: { data: "desc" } }), prisma.diputacioAgendaEntry.count({ where })]);
    facetaTipus.agenda = n;
    docs.push(...rows.map((r) => docAgenda(perId.get(r.diputacioId)!, r)));
  }

  const ordenats = docs.sort((a, b) => (p.ordre === "import" ? (b.import ?? 0) - (a.import ?? 0) : (b.data ?? 0) - (a.data ?? 0)));
  const pagina = ordenats.slice(offset, offset + limit);
  const total = Object.values(facetaTipus).reduce((a, n) => a + n, 0);
  return {
    resultats: pagina.map(({ _vectors: _v, ...d }) => ({ ...d, ressaltat: { titol: null, text: null }, puntuacio: null })),
    total,
    facetes: { tipus: facetaTipus },
    motor: "postgres",
    hibrida: false,
    avis: "Meilisearch no està disponible: cerca literal a la base de dades (sense semàntica ni facetes completes).",
    ms: Date.now() - t0,
  };
}
