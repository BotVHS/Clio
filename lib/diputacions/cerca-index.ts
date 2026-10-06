/**
 * Indexació de la cerca universal d'Institucions a Meilisearch
 * (`institucions_docs`), igual que la resta de Clio (lib/meilisearch.ts:
 * MEILISEARCH_HOST/MEILISEARCH_API_KEY; embeddings de lib/embeddings.ts pujats
 * com a vectors `userProvided`). Els embeddings es desen a InstitucioChunk amb
 * un hash del text per reaprofitar-los entre reindexacions. NOMÉS servidor.
 */

import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import type { Diputacio } from "@prisma/client";
import { meilisearchClient } from "@/lib/meilisearch";
import { generateEmbedding, getEmbeddingProvider } from "@/lib/embeddings";
import { logger } from "@/lib/logger";
import {
  ATRIBUTS_CERCABLES, ATRIBUTS_FILTRABLES, ATRIBUTS_ORDENABLES, EMBEDDER_INSTITUCIONS, INDEX_INSTITUCIONS,
  docAgenda, docAlerta, docCarrec, docConveni, docLicitacio, docPressupost, docRetribucio, docSubvencio, docsActa,
  mereixEmbedding, textEmbeddingDoc, type DocInstitucio, type InstitucioRef,
} from "./cerca-core";
import { quotaRestant, sumaUs } from "./config";

export function indexInstitucions() {
  return meilisearchClient.index<DocInstitucio>(INDEX_INSTITUCIONS);
}

export async function meiliDisponible(): Promise<boolean> {
  try {
    await meilisearchClient.health();
    return true;
  } catch {
    return false;
  }
}

const estat = { configurat: false, vectors: false, dimensions: null as number | null };

export async function configuraIndex(dimensions: number | null): Promise<{ vectors: boolean }> {
  if (estat.configurat && (dimensions === null || estat.dimensions === dimensions)) return { vectors: estat.vectors };
  await meilisearchClient.createIndex(INDEX_INSTITUCIONS, { primaryKey: "id" }).waitTask({ timeout: 30_000 }).catch(() => null);
  await indexInstitucions()
    .updateSettings({
      searchableAttributes: ATRIBUTS_CERCABLES,
      filterableAttributes: ATRIBUTS_FILTRABLES,
      sortableAttributes: ATRIBUTS_ORDENABLES,
      rankingRules: ["words", "typo", "proximity", "attribute", "sort", "exactness"],
      typoTolerance: { enabled: true, minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 } },
      faceting: { maxValuesPerFacet: 300 },
      pagination: { maxTotalHits: 5000 },
    })
    .waitTask({ timeout: 120_000 });
  let vectors = estat.vectors;
  if (dimensions) {
    try {
      await meilisearchClient.updateExperimentalFeatures({ vectorStore: true } as never).catch(() => null);
      const t = await indexInstitucions().updateEmbedders({ [EMBEDDER_INSTITUCIONS]: { source: "userProvided", dimensions } }).waitTask({ timeout: 300_000 });
      vectors = t.status === "succeeded";
    } catch (err) {
      logger.warn({ err: String(err) }, "[institucions-cerca] Meilisearch sense vectors (només text)");
      vectors = false;
    }
  }
  Object.assign(estat, { configurat: true, vectors, dimensions: dimensions ?? estat.dimensions });
  return { vectors };
}

export async function detectaVectors(): Promise<{ vectors: boolean; dimensions: number | null }> {
  if (estat.configurat) return { vectors: estat.vectors, dimensions: estat.dimensions };
  try {
    const e = (await indexInstitucions().getEmbedders()) as Record<string, { dimensions?: number } | null> | null;
    const d = e?.[EMBEDDER_INSTITUCIONS];
    if (d) Object.assign(estat, { configurat: true, vectors: true, dimensions: d.dimensions ?? null });
  } catch {
    /* sense embedders */
  }
  return { vectors: estat.vectors, dimensions: estat.dimensions };
}

// ─── Embeddings amb memòria cau ──────────────────────────────────────────────

export class EmbedderInstitucions {
  model = getEmbeddingProvider().model;
  fallades = 0;
  desactivat = process.env.INSTITUCIONS_SENSE_EMBEDDINGS === "1";
  dimensions: number | null = null;
  nous = 0;
  reutilitzats = 0;
  /** Ids amb vector generat en aquesta execució */
  nousIds = new Set<string>();
  constructor(public quota: number) {}

  hash(text: string): string {
    return createHash("sha1").update(`${this.model}\n${text}`).digest("hex");
  }

  /** Vectors per als documents que en mereixen (cau → generació dins la quota). */
  async vectors(diputacioId: string, docs: DocInstitucio[]): Promise<void> {
    const candidats = docs.filter(mereixEmbedding);
    if (!candidats.length) return;
    const cau = await prisma.institucioChunk.findMany({ where: { id: { in: candidats.map((d) => d.id) } }, select: { id: true, hash: true, embedding: true } });
    const perId = new Map(cau.map((c) => [c.id, c]));
    for (const d of candidats) {
      const text = textEmbeddingDoc(d);
      const h = this.hash(text);
      const c = perId.get(d.id);
      if (c && c.hash === h && Array.isArray(c.embedding)) {
        d._vectors = { [EMBEDDER_INSTITUCIONS]: c.embedding as number[] };
        this.dimensions ??= (c.embedding as number[]).length;
        this.reutilitzats++;
        continue;
      }
      if (this.desactivat || this.quota <= 0) continue;
      try {
        const v = await generateEmbedding(text);
        if (!Array.isArray(v) || !v.length) throw new Error("Embedding buit");
        this.fallades = 0;
        this.quota--;
        this.nous++;
        this.nousIds.add(d.id);
        this.dimensions ??= v.length;
        d._vectors = { [EMBEDDER_INSTITUCIONS]: v };
        await prisma.institucioChunk.upsert({
          where: { id: d.id },
          create: { id: d.id, diputacioId, tipus: d.tipus, refId: d.refId, hash: h, embedding: v, embeddingModel: this.model, embeddingAt: new Date() },
          update: { hash: h, embedding: v, embeddingModel: this.model, embeddingAt: new Date() },
        });
      } catch (err) {
        if (++this.fallades >= 3) {
          this.desactivat = true;
          logger.warn({ err: String(err) }, "[institucions-cerca] Embeddings desactivats per a aquesta execució");
        }
      }
    }
  }
}

// ─── Fonts de documents ──────────────────────────────────────────────────────

interface FontDocs {
  tipus: string;
  /** Lot de documents pendents (o tots si `tot`) a partir del cursor `despresDe` (id) */
  lot(inst: InstitucioRef, opts: { tot: boolean; desDe: Date | null; despresDe: string | null; mida: number }): Promise<{ docs: DocInstitucio[]; darrerId: string | null; ids: string[] }>;
  marca?(ids: string[]): Promise<void>;
}

const pagina = <T extends { id: string }>(rows: T[], f: (r: T) => DocInstitucio | DocInstitucio[]) => ({
  docs: rows.flatMap((r) => f(r)),
  darrerId: rows.length ? rows[rows.length - 1].id : null,
  ids: rows.map((r) => r.id),
});

const FONTS: FontDocs[] = [
  {
    tipus: "licitacio",
    async lot(inst, o) {
      const rows = await prisma.diputacioLicitacio.findMany({
        where: { diputacioId: inst.id, ...(o.tot ? {} : { indexatAt: null }), ...(o.despresDe ? { id: { gt: o.despresDe } } : {}) },
        orderBy: { id: "asc" }, take: o.mida,
        select: { id: true, objecte: true, adjudicatari: true, nifAdjudicatari: true, expedient: true, organ: true, procediment: true, tipusContracte: true, estat: true, font: true, importAdjudicacio: true, dataAdjudicacio: true, dataPublicacio: true, url: true, codiCpv: true, ofertesRebudes: true },
      });
      return pagina(rows, (r) => docLicitacio(inst, r));
    },
    async marca(ids) {
      await prisma.diputacioLicitacio.updateMany({ where: { id: { in: ids } }, data: { indexatAt: new Date() } });
    },
  },
  {
    tipus: "subvencio",
    async lot(inst, o) {
      const rows = await prisma.diputacioSubvencio.findMany({
        where: { diputacioId: inst.id, ...(o.tot ? {} : { indexatAt: null }), ...(o.despresDe ? { id: { gt: o.despresDe } } : {}) },
        orderBy: { id: "asc" }, take: o.mida,
        select: { id: true, convocatoria: true, objecte: true, beneficiari: true, nifBeneficiari: true, organ: true, finalitat: true, instrument: true, import: true, dataConcessio: true, any: true, basesUrl: true },
      });
      return pagina(rows, (r) => docSubvencio(inst, r));
    },
    async marca(ids) {
      await prisma.diputacioSubvencio.updateMany({ where: { id: { in: ids } }, data: { indexatAt: new Date() } });
    },
  },
  {
    tipus: "conveni",
    async lot(inst, o) {
      const rows = await prisma.diputacioConveni.findMany({
        where: { diputacioId: inst.id, ...(o.tot ? {} : { indexatAt: null }), ...(o.despresDe ? { id: { gt: o.despresDe } } : {}) },
        orderBy: { id: "asc" }, take: o.mida,
        select: { id: true, titol: true, objecte: true, materia: true, signants: true, dataSignatura: true, aportacio: true, pdfUrl: true, vigent: true },
      });
      return pagina(rows, (r) => docConveni(inst, r));
    },
    async marca(ids) {
      await prisma.diputacioConveni.updateMany({ where: { id: { in: ids } }, data: { indexatAt: new Date() } });
    },
  },
  {
    tipus: "acta",
    async lot(inst, o) {
      const rows = await prisma.diputacioActa.findMany({
        where: { diputacioId: inst.id, ...(o.tot ? {} : { indexatAt: null }), ...(o.despresDe ? { id: { gt: o.despresDe } } : {}) },
        orderBy: { id: "asc" }, take: Math.max(1, Math.floor(o.mida / 100)),
        select: { id: true, titol: true, organ: true, tipusDocument: true, data: true, textExtret: true, resum: true, pdfUrl: true, iaAnalisi: true },
      });
      return pagina(rows, (r) => docsActa(inst, r));
    },
    async marca(ids) {
      await prisma.diputacioActa.updateMany({ where: { id: { in: ids } }, data: { indexatAt: new Date() } });
    },
  },
  {
    tipus: "retribucio",
    async lot(inst, o) {
      const rows = await prisma.diputacioRetribucio.findMany({
        where: { diputacioId: inst.id, ...(o.tot || !o.desDe ? {} : { syncedAt: { gt: o.desDe } }), ...(o.despresDe ? { id: { gt: o.despresDe } } : {}) },
        orderBy: { id: "asc" }, take: o.mida,
        select: { id: true, any: true, nom: true, carrec: true, grupPolitic: true, regimDedicacio: true, importAnualBrut: true, tipus: true, fontUrl: true },
      });
      return pagina(rows, (r) => docRetribucio(inst, r));
    },
  },
  {
    tipus: "agenda",
    async lot(inst, o) {
      const rows = await prisma.diputacioAgendaEntry.findMany({
        where: { diputacioId: inst.id, ...(o.tot || !o.desDe ? {} : { createdAt: { gt: o.desDe } }), ...(o.despresDe ? { id: { gt: o.despresDe } } : {}) },
        orderBy: { id: "asc" }, take: o.mida,
        select: { id: true, persona: true, activitat: true, data: true, lloc: true, descripcio: true, url: true },
      });
      return pagina(rows, (r) => docAgenda(inst, r));
    },
  },
  {
    tipus: "pressupost",
    async lot(inst, o) {
      const rows = await prisma.diputacioPressupost.findMany({
        where: { diputacioId: inst.id, nivell: { lte: 3 }, ...(o.tot || !o.desDe ? {} : { syncedAt: { gt: o.desDe } }), ...(o.despresDe ? { id: { gt: o.despresDe } } : {}) },
        orderBy: { id: "asc" }, take: o.mida,
        select: { id: true, anyExercici: true, fase: true, tipusPartida: true, classificacioTipus: true, classificacioCodi: true, concepte: true, import: true, fontUrl: true },
      });
      return pagina(rows, (r) => docPressupost(inst, r));
    },
  },
  {
    tipus: "carrec",
    async lot(inst, o) {
      const rows = await prisma.diputacioCarrec.findMany({
        where: { diputacioId: inst.id, ...(o.tot || !o.desDe ? {} : { updatedAt: { gt: o.desDe } }), ...(o.despresDe ? { id: { gt: o.despresDe } } : {}) },
        orderBy: { id: "asc" }, take: o.mida,
        select: { id: true, nom: true, carrec: true, grupPolitic: true, areaDelegada: true, actiu: true },
      });
      return pagina(rows, (r) => docCarrec(inst, r));
    },
  },
  {
    tipus: "alerta",
    async lot(inst, o) {
      const rows = await prisma.institucioAlerta.findMany({
        where: { diputacioId: inst.id, estat: { not: "DESCARTADA" }, ...(o.tot || !o.desDe ? {} : { updatedAt: { gt: o.desDe } }), ...(o.despresDe ? { id: { gt: o.despresDe } } : {}) },
        orderBy: { id: "asc" }, take: o.mida,
        select: { id: true, regla: true, severitat: true, titol: true, descripcio: true, redaccioIa: true, entitat: true, import: true, data: true, estat: true },
      });
      return pagina(rows, (r) => docAlerta(inst, r));
    },
  },
];

export interface ResultatIndex {
  documents: number;
  embeddingsNous: number;
  embeddingsReutilitzats: number;
  vectors: boolean;
  errors: string[];
}

/**
 * Indexa una institució. Incremental: només el que ha canviat des de la darrera
 * indexació. `tot`: ho reenvia tot (després de «Reindexar»).
 */
export async function indexaInstitucio(
  dip: Diputacio,
  opts: {
    tot?: boolean;
    /** Només genera els embeddings que falten i puja els documents afectats */
    nomesEmbeddings?: boolean;
    embedder?: EmbedderInstitucions;
    onProgres?: (m: string) => void;
    cancel?: () => boolean;
  } = {}
): Promise<ResultatIndex> {
  const inst: InstitucioRef = { id: dip.id, slug: dip.slug, nom: dip.nom, tipus: dip.tipus };
  const embedder = opts.embedder ?? new EmbedderInstitucions(await quotaRestant("EMBEDDINGS"));
  const fontEstat = await prisma.institucioFontEstat.findUnique({ where: { diputacioId_dataset: { diputacioId: dip.id, dataset: "CERCA_INDEX" } } });
  const desDe = fontEstat?.cursor && !opts.tot ? new Date(fontEstat.cursor) : null;
  const inici = new Date();
  const res: ResultatIndex = { documents: 0, embeddingsNous: 0, embeddingsReutilitzats: 0, vectors: false, errors: [] };
  const nousAbans = embedder.nous;
  const reutAbans = embedder.reutilitzats;
  let configurat = false;
  const recorreTot = !!opts.tot || !!opts.nomesEmbeddings;
  if (opts.tot) await indexInstitucions().deleteDocuments({ filter: `diputacioId = ${JSON.stringify(dip.id)}` }).waitTask({ timeout: 300_000 }).catch(() => null);

  for (const font of FONTS) {
    let despresDe: string | null = null;
    for (;;) {
      if (opts.cancel?.()) throw new Error("Cancel·lat");
      const lot = await font.lot(inst, { tot: recorreTot, desDe: recorreTot ? null : desDe, despresDe, mida: 500 });
      const { darrerId, ids } = lot;
      if (!ids.length) break;
      await embedder.vectors(dip.id, lot.docs);
      const docs = opts.nomesEmbeddings ? lot.docs.filter((d) => embedder.nousIds.has(d.id)) : lot.docs;
      despresDe = darrerId;
      if (!docs.length) {
        if (opts.nomesEmbeddings && embedder.quota <= 0) break;
        continue;
      }
      if (!configurat) {
        res.vectors = (await configuraIndex(embedder.dimensions)).vectors;
        configurat = true;
      } else if (embedder.dimensions && !estat.dimensions) {
        res.vectors = (await configuraIndex(embedder.dimensions)).vectors;
      }
      // Amb un embedder userProvided, els documents sense vector s'han de marcar explícitament amb null
      if (!res.vectors) for (const d of docs) delete d._vectors;
      else for (const d of docs) if (!d._vectors) d._vectors = { [EMBEDDER_INSTITUCIONS]: null };
      const t = await indexInstitucions().addDocuments(docs, { primaryKey: "id" }).waitTask({ timeout: 300_000 });
      if (t.status !== "succeeded") {
        res.errors.push(`${font.tipus}: ${t.error?.message ?? t.status}`);
        break;
      }
      if (!opts.nomesEmbeddings) await font.marca?.(ids);
      res.documents += docs.length;
      opts.onProgres?.(`${dip.nom}: ${res.documents.toLocaleString("ca-ES")} documents indexats (${font.tipus})`);
    }
  }
  res.embeddingsNous = embedder.nous - nousAbans;
  res.embeddingsReutilitzats = embedder.reutilitzats - reutAbans;
  if (res.embeddingsNous) await sumaUs("EMBEDDINGS", res.embeddingsNous);
  if (opts.nomesEmbeddings) return res;
  await prisma.institucioFontEstat.upsert({
    where: { diputacioId_dataset: { diputacioId: dip.id, dataset: "CERCA_INDEX" } },
    create: { diputacioId: dip.id, dataset: "CERCA_INDEX", cursor: inici.toISOString(), ultimIntent: inici, ultimOk: res.errors.length ? null : new Date(), ultimError: res.errors[0] ?? null, registres: res.documents, backfillComplet: true },
    update: { ...(res.errors.length ? {} : { cursor: inici.toISOString(), ultimOk: new Date() }), ultimIntent: inici, ultimError: res.errors[0] ?? null, registres: { increment: res.documents } },
  });
  return res;
}

/** Esborra l'índex sencer i marca tot per reindexar (botó «Reindexar»). */
export async function reiniciaIndex(): Promise<void> {
  await meilisearchClient.deleteIndex(INDEX_INSTITUCIONS).waitTask({ timeout: 300_000 }).catch(() => null);
  estat.configurat = false;
  estat.vectors = false;
  estat.dimensions = null;
  await Promise.all([
    prisma.diputacioLicitacio.updateMany({ where: { indexatAt: { not: null } }, data: { indexatAt: null } }),
    prisma.diputacioSubvencio.updateMany({ where: { indexatAt: { not: null } }, data: { indexatAt: null } }),
    prisma.diputacioConveni.updateMany({ where: { indexatAt: { not: null } }, data: { indexatAt: null } }),
    prisma.diputacioActa.updateMany({ where: { indexatAt: { not: null } }, data: { indexatAt: null } }),
    prisma.institucioFontEstat.deleteMany({ where: { dataset: "CERCA_INDEX" } }),
  ]);
}

export async function estadistiquesIndex(): Promise<{ disponible: boolean; documents: number | null; vectors: boolean; embeddingsDesats: number }> {
  const embeddingsDesats = await prisma.institucioChunk.count({ where: { embeddingAt: { not: null } } });
  if (!(await meiliDisponible())) return { disponible: false, documents: null, vectors: false, embeddingsDesats };
  try {
    const s = await indexInstitucions().getStats();
    const v = await detectaVectors();
    return { disponible: true, documents: s.numberOfDocuments, vectors: v.vectors, embeddingsDesats };
  } catch {
    return { disponible: true, documents: 0, vectors: false, embeddingsDesats };
  }
}
