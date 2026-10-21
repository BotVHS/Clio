/**
 * Cerca universal — un únic camp de cerca semàntica sobre totes les fonts que
 * ja tenen embedding a l'esquema (Intervencions, Propostes de Resolució,
 * Decrets Municipals, Base de Coneixement, Drive) i els punts dels programes
 * electorals dels espais municipals de l'usuari, respectant els permisos
 * granulars de l'usuari (lib/permissions.ts) i, per al Drive, el mateix filtre
 * d'accés que ja fa servir lib/drive-search.ts (re-comprovat a la BD). El Drive
 * combina a més cerca full-text (Meilisearch) perquè títols i números exactes
 * també coincideixin.
 *
 * A diferència de "Cerca IA" (lib/cerca-ia-core.ts), aquí NO hi ha interpretació
 * amb LLM — només ranking per similitud, pensat per a un accés ràpid tipus
 * "command palette" i per a la pàgina /cerca-universal.
 */

import { esAdminOMaster } from "./roles";
import { prisma } from "./prisma";
import { generateEmbedding } from "./embeddings";
import { cosineSimilarity } from "./vector-math";
import { hasPermission } from "./permissions";
import { espaisAmbPermis } from "./municipi-db";
import { searchDriveFullText, searchDriveSemantic } from "./drive-search";
import { resolveDriveAccess } from "./drive-mcp";
import { driveHitSnippet, mergeDriveRankings } from "./drive-mcp-helpers";
import { getOrSetCache, hashKey } from "./cache";
import { logger } from "./logger";
import type { Role } from "@prisma/client";

const SEARCH_CACHE_TTL_SECONDS = 120;

export type UniversalHitType = "intervencio" | "proposta_resolucio" | "municipi_decret" | "programa_punt" | "coneixement" | "drive" | "post_social";

export interface UniversalHit {
  type: UniversalHitType;
  id: string;
  title: string;
  snippet: string | null;
  date: string; // ISO
  url: string;
  score: number;
}

const PER_SOURCE_LIMIT = 8;
const MIN_SCORE = 0.3;

/** 0 si el vector desat no és un array de números (null, format antic...). */
function similitud(queryEmbedding: number[], embedding: unknown): number {
  if (!Array.isArray(embedding) || !embedding.length || typeof embedding[0] !== "number") return 0;
  return cosineSimilarity(queryEmbedding, embedding as number[]);
}

function truncate(text: string | null | undefined, max = 180): string | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

async function searchIntervencions(userId: string, role: Role, queryEmbedding: number[]): Promise<UniversalHit[]> {
  if (!(await hasPermission(userId, role, "intervencions", "VIEW"))) return [];
  const rows = await prisma.intervencio.findMany({
    where: { embeddingAt: { not: null } },
    select: { id: true, politic: true, tipusIntervencio: true, data: true, resum: true, embedding: true },
  });
  return rows
    .map((r) => ({ r, score: similitud(queryEmbedding, r.embedding) }))
    .filter((x) => x.score > MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, PER_SOURCE_LIMIT)
    .map(({ r, score }) => ({
      type: "intervencio" as const,
      id: r.id,
      title: `${r.politic} — ${r.tipusIntervencio.replace(/_/g, " ").toLowerCase()}`,
      snippet: truncate(r.resum),
      date: r.data.toISOString(),
      url: `/intervencio/${r.id}`,
      score,
    }));
}

async function searchPropostes(userId: string, role: Role, queryEmbedding: number[]): Promise<UniversalHit[]> {
  if (!(await hasPermission(userId, role, "propostes-resolucio", "VIEW"))) return [];
  const rows = await prisma.propostaResolucio.findMany({
    where: { embeddingAt: { not: null } },
    select: { id: true, titol: true, data: true, resum: true, embedding: true },
  });
  return rows
    .map((r) => ({ r, score: similitud(queryEmbedding, r.embedding) }))
    .filter((x) => x.score > MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, PER_SOURCE_LIMIT)
    .map(({ r, score }) => ({
      type: "proposta_resolucio" as const,
      id: r.id,
      title: r.titol,
      snippet: truncate(r.resum),
      date: r.data.toISOString(),
      url: `/propostes-resolucio/${r.id}`,
      score,
    }));
}

/** Decrets: només dels espais municipals on l'usuari és membre amb permís de veure'ls. */
async function searchMunicipi(userId: string, _role: Role, queryEmbedding: number[]): Promise<UniversalHit[]> {
  const espais = await espaisAmbPermis(userId, "decrets", "VIEW");
  if (espais.length === 0) return [];
  const slugById = new Map(espais.map((e) => [e.id, e.slug]));
  const rows = await prisma.municipiDecret.findMany({
    where: { espaiId: { in: espais.map((e) => e.id) }, embeddingAt: { not: null } },
    select: { id: true, espaiId: true, titol: true, data: true, resum: true, embedding: true },
  });
  return rows
    .map((r) => ({ r, score: similitud(queryEmbedding, r.embedding) }))
    .filter((x) => x.score > MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, PER_SOURCE_LIMIT)
    .map(({ r, score }) => ({
      type: "municipi_decret" as const,
      id: r.id,
      title: r.titol,
      snippet: truncate(r.resum),
      date: r.data.toISOString(),
      url: `/municipi/${slugById.get(r.espaiId)}/decrets/${r.id}`,
      score,
    }));
}

/**
 * Punts dels programes electorals: només dels espais municipals on l'usuari és
 * membre amb el permís `programa` (≥ VIEW), com els decrets. Semàntica si el
 * punt té embedding i, si no, coincidència literal al títol, resum o missatge.
 */
async function searchProgramaPunts(userId: string, query: string, queryEmbedding: number[] | null): Promise<UniversalHit[]> {
  const espais = await espaisAmbPermis(userId, "programa", "VIEW");
  if (espais.length === 0) return [];
  const slugById = new Map(espais.map((e) => [e.id, e.slug]));
  const rows = await prisma.programaPunt.findMany({
    where: { programa: { espaiId: { in: espais.map((e) => e.id) } }, estat: { not: "DESCARTAT" } },
    select: {
      id: true, programaId: true, codi: true, titol: true, resum: true, missatgeClau: true, updatedAt: true, embedding: true,
      programa: { select: { espaiId: true, eleccioAny: true } },
    },
    take: 5000,
  });
  const termes = query.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/).filter((t) => t.length >= 3);
  const literal = (text: string): number => {
    if (!termes.length) return 0;
    const t = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return termes.filter((x) => t.includes(x)).length / termes.length;
  };
  return rows
    .map((r) => {
      const sem = queryEmbedding ? similitud(queryEmbedding, r.embedding) : 0;
      const lit = literal(`${r.codi ?? ""} ${r.titol} ${r.resum ?? ""} ${r.missatgeClau ?? ""}`);
      return { r, score: Math.max(sem, lit > 0 ? 0.3 + 0.4 * lit : 0) };
    })
    .filter((x) => x.score > MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, PER_SOURCE_LIMIT)
    .map(({ r, score }) => ({
      type: "programa_punt" as const,
      id: r.id,
      title: `${r.codi ? `${r.codi}. ` : ""}${r.titol} (programa ${r.programa.eleccioAny})`,
      snippet: truncate(r.resum ?? r.missatgeClau),
      date: r.updatedAt.toISOString(),
      url: `/municipi/${slugById.get(r.programa.espaiId)}/programa/${r.programaId}/punts/${r.id}`,
      score,
    }));
}

async function searchConeixement(userId: string, role: Role, queryEmbedding: number[]): Promise<UniversalHit[]> {
  if (!(await hasPermission(userId, role, "coneixement", "VIEW"))) return [];
  const rows = await prisma.documentConeixement.findMany({
    where: { embeddingAt: { not: null } },
    select: { id: true, nom: true, createdAt: true, contingut: true, embedding: true },
  });
  return rows
    .map((r) => ({ r, score: similitud(queryEmbedding, r.embedding) }))
    .filter((x) => x.score > MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, PER_SOURCE_LIMIT)
    .map(({ r, score }) => ({
      type: "coneixement" as const,
      id: r.id,
      title: r.nom,
      snippet: truncate(r.contingut),
      date: r.createdAt.toISOString(),
      url: `/coneixement/${r.id}`,
      score,
    }));
}

async function searchPostSocial(userId: string, role: Role, queryEmbedding: number[]): Promise<UniversalHit[]> {
  if (!(await hasPermission(userId, role, "xarxes-socials", "VIEW"))) return [];
  const rows = await prisma.postSocial.findMany({
    where: { enBaseConeixement: true, embeddingAt: { not: null } },
    select: {
      id: true, compteId: true, textPost: true, resumIA: true, dataPublicacio: true, embedding: true,
      compte: { select: { nom: true } },
    },
  });
  return rows
    .map((r) => ({ r, score: similitud(queryEmbedding, r.embedding) }))
    .filter((x) => x.score > MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, PER_SOURCE_LIMIT)
    .map(({ r, score }) => ({
      type: "post_social" as const,
      id: r.id,
      title: `Post de ${r.compte.nom}`,
      snippet: truncate(r.resumIA || r.textPost),
      date: r.dataPublicacio.toISOString(),
      url: `/xarxes-socials/${r.compteId}`,
      score,
    }));
}

async function searchDrive(userId: string, role: Role, query: string): Promise<UniversalHit[]> {
  if (!(await hasPermission(userId, role, "drive", "VIEW"))) return [];
  const isAdmin = esAdminOMaster(role);
  // Full-text (Meilisearch: títols, números i text literal) + semàntica (embeddings),
  // fusionades per rang i deduplicades per id.
  const [ft, semIds] = await Promise.all([
    searchDriveFullText(query, { userId, isAdmin, limit: PER_SOURCE_LIMIT * 2 }),
    searchDriveSemantic(query, { userId, isAdmin, limit: PER_SOURCE_LIMIT * 2 }),
  ]);
  const ranked = mergeDriveRankings(ft.hits.map((h) => h.id), semIds);
  if (ranked.length === 0) return [];
  const ftById = new Map(ft.hits.map((h) => [h.id, h]));

  // Filtre de permisos a la BD (font de veritat): l'índex pot estar desfasat.
  // Es re-comprova també la cadena d'avantpassats (paperera) com a /api/drive/*.
  const ids = ranked.map((r) => r.id);
  const [nodes, accessMap] = await Promise.all([
    prisma.driveNode.findMany({
      where: { id: { in: ids }, eliminat: false },
      select: { id: true, nom: true, resumIA: true, updatedAt: true },
    }),
    resolveDriveAccess({ id: userId, role }, ids),
  ]);
  const byId = new Map(nodes.map((n) => [n.id, n]));

  return ranked
    .map(({ id, score }): UniversalHit | null => {
      const node = byId.get(id);
      if (!node || !accessMap.get(id)?.access.ok) return null;
      return {
        type: "drive" as const,
        id: node.id,
        title: node.nom,
        // Fragment on apareix la coincidència literal (text pla), o el resum IA
        snippet: driveHitSnippet(ftById.get(id)?._formatted, 180) ?? truncate(node.resumIA),
        date: node.updatedAt.toISOString(),
        url: `/arxius/${node.id}/editar`,
        // Puntuació RRF normalitzada (0..1), comparable amb la resta de fonts
        score,
      };
    })
    .filter((h): h is UniversalHit => h !== null)
    .slice(0, PER_SOURCE_LIMIT);
}

export interface UniversalSearchResult {
  hits: UniversalHit[];
  tookMs: number;
}

export async function runUniversalSearch(
  query: string,
  userId: string,
  role: Role
): Promise<UniversalSearchResult> {
  const trimmed = query.trim();
  if (!trimmed) return { hits: [], tookMs: 0 };

  const cacheKey = `search:universal:${userId}:${role}:${hashKey(trimmed)}`;

  return getOrSetCache(cacheKey, SEARCH_CACHE_TTL_SECONDS, async () => {
    const started = Date.now();
    // Si el servei d'embeddings no respon, es manté la cerca literal (punts del
    // programa) i la full-text del Drive en lloc de fallar sencera.
    let queryEmbedding: number[] | null = null;
    try {
      queryEmbedding = await generateEmbedding(trimmed);
    } catch (err) {
      logger.warn({ err }, "[cerca-universal] Embedding no disponible; només cerca literal");
    }

    // Cada font és independent: si una falla (taula sense migrar, BD saturada,
    // vector malmès...) es descarta aquella font en lloc de retornar un 500.
    const font = async (nom: string, fn: () => Promise<UniversalHit[]>): Promise<UniversalHit[]> => {
      try {
        return await fn();
      } catch (err) {
        logger.warn({ err, font: nom }, "[cerca-universal] Font no disponible");
        return [];
      }
    };
    const semantica = (nom: string, fn: (e: number[]) => Promise<UniversalHit[]>) =>
      queryEmbedding ? font(nom, () => fn(queryEmbedding!)) : Promise.resolve([]);

    const results = await Promise.all([
      semantica("intervencions", (e) => searchIntervencions(userId, role, e)),
      semantica("propostes", (e) => searchPropostes(userId, role, e)),
      semantica("municipi", (e) => searchMunicipi(userId, role, e)),
      font("programa", () => searchProgramaPunts(userId, trimmed, queryEmbedding)),
      semantica("coneixement", (e) => searchConeixement(userId, role, e)),
      semantica("xarxes", (e) => searchPostSocial(userId, role, e)),
      font("drive", () => searchDrive(userId, role, trimmed)),
    ]);

    const hits = results.flat().sort((a, b) => b.score - a.score);
    return { hits, tookMs: Date.now() - started };
  });
}
