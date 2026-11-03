/**
 * Eines MCP (Model Context Protocol) — accés de només lectura al corpus
 * d'intervencions parlamentàries, propostes de resolució i documents de la
 * Base de Coneixement (programa electoral, programa marc, notes de premsa...).
 *
 * Reaprofita la mateixa infraestructura que "Cerca IA" (lib/cerca-ia-core.ts,
 * lib/embeddings.ts): embeddings pre-calculats + similitud per cosinus, calculada
 * a la BD amb pgvector si hi és o amb la cache de vectors (lib/cerca-vectorial.ts),
 * només entre vectors del mateix model.
 * Cada crida:
 *  1. Comprova el permís granular corresponent ("cerca-ia" o "coneixement", VIEW)
 *     de l'usuari propietari de la clau.
 *  2. Executa l'eina.
 *  3. Escriu una entrada d'auditoria (MCP_TOOL_CALL) sense contingut sensible.
 */

import { esAdminOMaster } from "./roles";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { generateEmbedding, getEmbeddingProvider } from "./embeddings";
import { cercaVectorial, type ResultatVectorial } from "./cerca-vectorial";
import { hasPermission } from "./permissions";
import { audit } from "./audit-logger";
import { searchDriveFullText, searchDriveSemantic } from "./drive-search";
// Eines MCP: els nodes SECRET queden ocults (lib/drive-classificacio)
import { resolveDriveAccessMcp as resolveDriveAccess } from "./drive-mcp";
import { NOT_EXPLICIT_SECRET } from "./drive-classificacio-server";
import { driveHitSnippet, mergeDriveRankings, paginateText, DRIVE_TEXT_PAGE_CHARS } from "./drive-mcp-helpers";
import type { McpAuthUser } from "./mcp-auth";

const MAX_LIMIT = 30;
const DEFAULT_LIMIT = 15;
const SNIPPET_CHARS = 600;

export class McpToolError extends Error {
  constructor(message: string, public code: "FORBIDDEN" | "NOT_FOUND" | "BAD_INPUT" | "CONFLICT" | "RATE_LIMITED") {
    super(message);
  }
}

async function requireCercaIaAccess(user: McpAuthUser): Promise<void> {
  const allowed = await hasPermission(user.id, user.role, "cerca-ia", "VIEW");
  if (!allowed) {
    throw new McpToolError(
      "Aquest usuari no té accés a Cerca IA — la clau MCP no pot fer cerques.",
      "FORBIDDEN"
    );
  }
}

async function requireConeixementAccess(user: McpAuthUser): Promise<void> {
  const allowed = await hasPermission(user.id, user.role, "coneixement", "VIEW");
  if (!allowed) {
    throw new McpToolError(
      "Aquest usuari no té accés a la Base de Coneixement — la clau MCP no pot consultar-la.",
      "FORBIDDEN"
    );
  }
}

/** No llença: els posts de xarxes socials són opcionals dins cerca_base_coneixement. */
async function hasXarxesSocialsAccess(user: McpAuthUser): Promise<boolean> {
  return hasPermission(user.id, user.role, "xarxes-socials", "VIEW");
}

async function requireXarxesSocialsAccess(user: McpAuthUser): Promise<void> {
  if (!(await hasXarxesSocialsAccess(user))) {
    throw new McpToolError(
      "Aquest usuari no té accés a Xarxes Socials — la clau MCP no pot consultar-ho.",
      "FORBIDDEN"
    );
  }
}

async function requireDriveAccess(user: McpAuthUser): Promise<void> {
  const allowed = await hasPermission(user.id, user.role, "drive", "VIEW");
  if (!allowed) {
    throw new McpToolError(
      "Aquest usuari no té accés al Drive — la clau MCP no pot consultar-lo.",
      "FORBIDDEN"
    );
  }
}

async function auditToolCall(
  user: McpAuthUser,
  apiKeyId: string,
  tool: string,
  details: Record<string, unknown>,
  outcome: "SUCCESS" | "FAILURE" = "SUCCESS"
): Promise<void> {
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "MCP_TOOL_CALL",
    resource: "McpApiKey",
    resourceId: apiKeyId,
    details: { tool, ...details },
    outcome,
    severity: "INFO",
  }).catch(() => null);
}

function snippet(text: string | null | undefined): string | null {
  if (!text) return null;
  return text.length > SNIPPET_CHARS ? text.slice(0, SNIPPET_CHARS) + "…" : text;
}

// ─── cerca_intervencions ───────────────────────────────────────────────────

export type DocTypeFilter = "intervencio" | "proposta_resolucio" | "totes";

export interface CercaIntervencionsInput {
  query: string;
  docType?: DocTypeFilter;
  limit?: number;
}

export interface CercaHit {
  id: string;
  docType: "intervencio" | "proposta_resolucio";
  titol: string | null;
  politic: string | null;
  data: string;
  resum: string | null;
  extracte: string | null;
  temesPrincipals: string[];
  score: number;
}

export async function cercaIntervencions(
  user: McpAuthUser,
  apiKeyId: string,
  input: CercaIntervencionsInput
): Promise<{ hits: CercaHit[] }> {
  await requireCercaIaAccess(user);

  const query = (input.query || "").trim();
  if (!query) throw new McpToolError("El paràmetre 'query' és obligatori.", "BAD_INPUT");
  const docType: DocTypeFilter = input.docType ?? "totes";
  const limit = Math.min(Math.max(input.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);

  let queryEmbedding: number[];
  try {
    queryEmbedding = await generateEmbedding(query);
  } catch (e) {
    await auditToolCall(user, apiKeyId, "cerca_intervencions", { query, docType }, "FAILURE");
    throw new McpToolError(`No s'ha pogut generar l'embedding de la consulta: ${String(e)}`, "BAD_INPUT");
  }

  // Primer els ids més semblants (sense textos), després només aquestes files
  const model = getEmbeddingProvider().model;
  const [intervTop, prTop] = await Promise.all([
    docType === "proposta_resolucio" ? Promise.resolve([] as ResultatVectorial[]) : cercaVectorial("Intervencio", queryEmbedding, { limit, model }),
    docType === "intervencio" ? Promise.resolve([] as ResultatVectorial[]) : cercaVectorial("PropostaResolucio", queryEmbedding, { limit, model }),
  ]);
  const scoreDe = new Map([...intervTop, ...prTop].map((r) => [r.id, r.score]));
  const [intervRows, prRows] = await Promise.all([
    intervTop.length
      ? prisma.intervencio.findMany({
          where: { id: { in: intervTop.map((r) => r.id) } },
          select: {
            id: true, politic: true, data: true, tipusIntervencio: true,
            resum: true, textComplet: true, temesPrincipals: true,
            comissio: { select: { nom: true } },
          },
        })
      : Promise.resolve([]),
    prTop.length
      ? prisma.propostaResolucio.findMany({
          where: { id: { in: prTop.map((r) => r.id) } },
          select: { id: true, titol: true, data: true, estat: true, resum: true, contingut: true, temesPrincipals: true },
        })
      : Promise.resolve([]),
  ]);

  const scored: CercaHit[] = [
    ...intervRows.map((r) => ({
      id: r.id,
      docType: "intervencio" as const,
      titol: null,
      politic: r.politic,
      data: r.data.toISOString(),
      resum: r.resum,
      extracte: snippet(r.textComplet),
      temesPrincipals: r.temesPrincipals,
      score: scoreDe.get(r.id) ?? 0,
    })),
    ...prRows.map((r) => ({
      id: r.id,
      docType: "proposta_resolucio" as const,
      titol: r.titol,
      politic: null,
      data: r.data.toISOString(),
      resum: r.resum,
      extracte: snippet(r.contingut),
      temesPrincipals: r.temesPrincipals,
      score: scoreDe.get(r.id) ?? 0,
    })),
  ]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  await auditToolCall(user, apiKeyId, "cerca_intervencions", {
    query, docType, resultCount: scored.length,
  });

  return { hits: scored };
}

// ─── cerca_base_coneixement ─────────────────────────────────────────────────

export interface CercaBaseConeixementInput {
  query: string;
  tipus?: "PROGRAMA_ELECTORAL" | "PROGRAMA_MARC" | "NOTA_PREMSA" | "ALTRE" | "tots";
  limit?: number;
}

export interface ConeixementHit {
  id: string;
  docType: "document_coneixement";
  nom: string;
  tipus: string;
  extracte: string | null;
  temesPrincipals: string[];
  score: number;
}

export interface PostSocialHit {
  id: string;
  docType: "post_social";
  nom: string;
  tipus: string; // plataforma (TIKTOK/TWITTER/INSTAGRAM), pel mateix camp que ConeixementHit.tipus
  extracte: string | null;
  temesPrincipals: string[];
  score: number;
}

export async function cercaBaseConeixement(
  user: McpAuthUser,
  apiKeyId: string,
  input: CercaBaseConeixementInput
): Promise<{ hits: (ConeixementHit | PostSocialHit)[] }> {
  await requireConeixementAccess(user);
  const canXarxesSocials = await hasXarxesSocialsAccess(user);

  const query = (input.query || "").trim();
  if (!query) throw new McpToolError("El paràmetre 'query' és obligatori.", "BAD_INPUT");
  const tipus = input.tipus && input.tipus !== "tots" ? input.tipus : undefined;
  const limit = Math.min(Math.max(input.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);

  let queryEmbedding: number[];
  try {
    queryEmbedding = await generateEmbedding(query);
  } catch (e) {
    await auditToolCall(user, apiKeyId, "cerca_base_coneixement", { query, tipus }, "FAILURE");
    throw new McpToolError(`No s'ha pogut generar l'embedding de la consulta: ${String(e)}`, "BAD_INPUT");
  }

  const model = getEmbeddingProvider().model;
  const [docTop, postTop] = await Promise.all([
    cercaVectorial("DocumentConeixement", queryEmbedding, { limit, model, filtre: { tipus } }),
    // Els posts no tenen "tipus" de document (PROGRAMA_ELECTORAL...) — s'inclouen
    // sempre que l'usuari hi tingui accés, independentment del filtre `tipus`.
    canXarxesSocials ? cercaVectorial("PostSocial", queryEmbedding, { limit, model, filtre: { nomesBaseConeixement: true } }) : Promise.resolve([] as ResultatVectorial[]),
  ]);
  const scoreDe = new Map([...docTop, ...postTop].map((r) => [r.id, r.score]));
  const [rows, postRows] = await Promise.all([
    docTop.length
      ? prisma.documentConeixement.findMany({
          where: { id: { in: docTop.map((r) => r.id) } },
          select: { id: true, nom: true, tipus: true, contingut: true, temesPrincipals: true },
        })
      : Promise.resolve([]),
    postTop.length
      ? prisma.postSocial.findMany({
          where: { id: { in: postTop.map((r) => r.id) }, enBaseConeixement: true },
          select: { id: true, textPost: true, resumIA: true, temesIA: true, compte: { select: { nom: true, plataforma: true } } },
        })
      : Promise.resolve([]),
  ]);

  const scored: (ConeixementHit | PostSocialHit)[] = [
    ...rows.map((r) => ({
      id: r.id,
      docType: "document_coneixement" as const,
      nom: r.nom,
      tipus: r.tipus,
      extracte: snippet(r.contingut),
      temesPrincipals: r.temesPrincipals,
      score: scoreDe.get(r.id) ?? 0,
    })),
    ...postRows.map((r) => ({
      id: r.id,
      docType: "post_social" as const,
      nom: `Post de ${r.compte.nom}`,
      tipus: r.compte.plataforma,
      extracte: snippet(r.resumIA || r.textPost),
      temesPrincipals: r.temesIA,
      score: scoreDe.get(r.id) ?? 0,
    })),
  ]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  await auditToolCall(user, apiKeyId, "cerca_base_coneixement", { query, tipus, resultCount: scored.length });

  return { hits: scored };
}

// ─── obtenir_document ───────────────────────────────────────────────────────

export interface ObtenirDocumentInput {
  id: string;
  docType: "intervencio" | "proposta_resolucio" | "document_coneixement" | "post_social" | "drive_node";
  /** Només per a drive_node: desplaçament (en caràcters) dins de textExtret. */
  offset?: number;
}

export async function obtenirDocument(
  user: McpAuthUser,
  apiKeyId: string,
  input: ObtenirDocumentInput
) {
  if (!input.id || !input.docType) {
    throw new McpToolError("Els paràmetres 'id' i 'docType' són obligatoris.", "BAD_INPUT");
  }

  if (input.docType === "drive_node") {
    return obtenirDriveNode(user, apiKeyId, input.id, input.offset ?? 0);
  }

  if (input.docType === "post_social") {
    await requireXarxesSocialsAccess(user);
    const post = await prisma.postSocial.findUnique({
      where: { id: input.id },
      select: {
        id: true, textPost: true, resumIA: true, temesIA: true, dataPublicacio: true,
        enBaseConeixement: true, compte: { select: { nom: true, plataforma: true, handle: true } },
      },
    });
    if (!post || !post.enBaseConeixement) {
      await auditToolCall(user, apiKeyId, "obtenir_document", { docType: input.docType, id: input.id }, "FAILURE");
      throw new McpToolError("Post de xarxes socials no trobat (o no marcat per a la Base de Coneixement).", "NOT_FOUND");
    }
    await auditToolCall(user, apiKeyId, "obtenir_document", { docType: input.docType, id: input.id });
    return {
      id: post.id,
      docType: "post_social" as const,
      compte: post.compte.nom,
      plataforma: post.compte.plataforma,
      handle: post.compte.handle,
      data: post.dataPublicacio.toISOString(),
      resum: post.resumIA,
      contingut: post.textPost,
      temesPrincipals: post.temesIA,
    };
  }

  if (input.docType === "document_coneixement") {
    await requireConeixementAccess(user);
    const doc = await prisma.documentConeixement.findUnique({
      where: { id: input.id },
      select: { id: true, nom: true, tipus: true, contingut: true, tags: true, temesPrincipals: true, createdAt: true },
    });
    if (!doc) {
      await auditToolCall(user, apiKeyId, "obtenir_document", { docType: input.docType, id: input.id }, "FAILURE");
      throw new McpToolError("Document de la Base de Coneixement no trobat.", "NOT_FOUND");
    }
    await auditToolCall(user, apiKeyId, "obtenir_document", { docType: input.docType, id: input.id });
    return {
      id: doc.id,
      docType: "document_coneixement" as const,
      nom: doc.nom,
      tipus: doc.tipus,
      data: doc.createdAt.toISOString(),
      contingut: doc.contingut,
      tags: doc.tags,
      temesPrincipals: doc.temesPrincipals,
    };
  }

  await requireCercaIaAccess(user);

  if (input.docType === "intervencio") {
    const doc = await prisma.intervencio.findUnique({
      where: { id: input.id },
      select: {
        id: true, politic: true, data: true, tipusIntervencio: true, tipusSessio: true,
        resum: true, textComplet: true, tags: true, temesPrincipals: true, linkVideo: true,
        comissio: { select: { nom: true } },
      },
    });
    if (!doc) {
      await auditToolCall(user, apiKeyId, "obtenir_document", { docType: input.docType, id: input.id }, "FAILURE");
      throw new McpToolError("Intervenció no trobada.", "NOT_FOUND");
    }
    await auditToolCall(user, apiKeyId, "obtenir_document", { docType: input.docType, id: input.id });
    return {
      id: doc.id,
      docType: "intervencio" as const,
      politic: doc.politic,
      data: doc.data.toISOString(),
      tipusIntervencio: doc.tipusIntervencio,
      tipusSessio: doc.tipusSessio,
      comissio: doc.comissio?.nom ?? null,
      resum: doc.resum,
      textComplet: doc.textComplet,
      tags: doc.tags,
      temesPrincipals: doc.temesPrincipals,
      linkVideo: doc.linkVideo,
    };
  }

  const pr = await prisma.propostaResolucio.findUnique({
    where: { id: input.id },
    select: {
      id: true, titol: true, numero: true, data: true, legislatura: true,
      contingut: true, resum: true, tags: true, temesPrincipals: true, estat: true,
    },
  });
  if (!pr) {
    await auditToolCall(user, apiKeyId, "obtenir_document", { docType: input.docType, id: input.id }, "FAILURE");
    throw new McpToolError("Proposta de resolució no trobada.", "NOT_FOUND");
  }
  await auditToolCall(user, apiKeyId, "obtenir_document", { docType: input.docType, id: input.id });
  return {
    id: pr.id,
    docType: "proposta_resolucio" as const,
    titol: pr.titol,
    numero: pr.numero,
    data: pr.data.toISOString(),
    legislatura: pr.legislatura,
    estat: pr.estat,
    contingut: pr.contingut,
    resum: pr.resum,
    tags: pr.tags,
    temesPrincipals: pr.temesPrincipals,
  };
}

// ─── llistar_temes ──────────────────────────────────────────────────────────

export async function llistarTemes(user: McpAuthUser, apiKeyId: string): Promise<{ temes: string[] }> {
  const [hasCercaIa, hasConeixement] = await Promise.all([
    hasPermission(user.id, user.role, "cerca-ia", "VIEW"),
    hasPermission(user.id, user.role, "coneixement", "VIEW"),
  ]);
  if (!hasCercaIa && !hasConeixement) {
    throw new McpToolError("Aquest usuari no té accés a cap font del corpus.", "FORBIDDEN");
  }

  const [interv, pr, coneixement] = await Promise.all([
    hasCercaIa ? prisma.intervencio.findMany({ select: { temesPrincipals: true } }) : Promise.resolve([]),
    hasCercaIa ? prisma.propostaResolucio.findMany({ select: { temesPrincipals: true } }) : Promise.resolve([]),
    hasConeixement ? prisma.documentConeixement.findMany({ select: { temesPrincipals: true } }) : Promise.resolve([]),
  ]);

  const temes = new Set<string>();
  for (const row of [...interv, ...pr, ...coneixement]) {
    for (const t of row.temesPrincipals) temes.add(t);
  }

  const result = Array.from(temes).sort((a, b) => a.localeCompare(b, "ca"));
  await auditToolCall(user, apiKeyId, "llistar_temes", { resultCount: result.length });
  return { temes: result };
}

// ─── Drive: cerca_arxius / llistar_carpeta / obtenir_document(drive_node) ───
//
// Accés: permís "drive" (VIEW) + accés al node = admin | propietari | Espai Comú |
// compartició USER/GRUP vigent (sobre el node o un avantpassat), i cap node de la
// cadena a la paperera (lib/drive-mcp.ts). Mai s'exposen rutaFisica, embeddings
// ni camps de xifratge.

const DRIVE_SNIPPET_CHARS = 280;
const MAX_FOLDER_ITEMS = 500;

export interface CercaArxiusInput {
  query: string;
  carpetaId?: string;
  limit?: number;
}

export interface DriveFileHit {
  id: string;
  docType: "drive_node";
  nom: string;
  tipus: "FITXER" | "CARPETA";
  ruta: string;
  mimetype: string | null;
  mida: number | null;
  updatedAt: string;
  resumIA: string | null;
  snippet: string | null;
  coincidencia: ("fulltext" | "semantic")[];
  score: number;
}

/** Sense accés i inexistent es reporten igual, per no revelar l'existència del node. */
function driveNotFound(what: string): McpToolError {
  return new McpToolError(`${what} no trobat o sense accés.`, "NOT_FOUND");
}

export async function cercaArxius(
  user: McpAuthUser,
  apiKeyId: string,
  input: CercaArxiusInput
): Promise<{ hits: DriveFileHit[] }> {
  await requireDriveAccess(user);

  const query = (input.query || "").trim();
  if (!query) throw new McpToolError("El paràmetre 'query' és obligatori.", "BAD_INPUT");
  if (query.length > 500) throw new McpToolError("La consulta és massa llarga (màx. 500 caràcters).", "BAD_INPUT");
  const limit = Math.min(Math.max(input.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const carpetaId = input.carpetaId?.trim() || undefined;
  const isAdmin = esAdminOMaster(user.role);

  if (carpetaId) {
    const folder = (await resolveDriveAccess(user, [carpetaId])).get(carpetaId);
    if (!folder?.access.ok || folder.chain[0]?.tipus !== "CARPETA") {
      await auditToolCall(user, apiKeyId, "cerca_arxius", { query, carpetaId }, "FAILURE");
      throw driveNotFound("Carpeta");
    }
  }

  // Amb carpetaId es demanen més candidats perquè el filtre de subarbre en descarta
  const fetchLimit = carpetaId ? Math.min(limit * 5, 100) : Math.min(limit * 2, 60);
  const [ft, semIds] = await Promise.all([
    searchDriveFullText(query, { userId: user.id, isAdmin, limit: fetchLimit }),
    searchDriveSemantic(query, { userId: user.id, isAdmin, limit: fetchLimit }),
  ]);
  const ftById = new Map(ft.hits.map((h) => [h.id, h]));
  const ranked = mergeDriveRankings(ft.hits.map((h) => h.id), semIds);
  if (!ranked.length) {
    await auditToolCall(user, apiKeyId, "cerca_arxius", { query, carpetaId, resultCount: 0 });
    return { hits: [] };
  }

  // Re-comprovació contra la BD (l'índex pot estar desfasat: paperera, canvis d'espai...)
  const ids = ranked.map((r) => r.id);
  const [accessMap, nodes] = await Promise.all([
    resolveDriveAccess(user, ids),
    prisma.driveNode.findMany({
      where: { id: { in: ids }, eliminat: false },
      select: { id: true, nom: true, tipus: true, mimetype: true, mida: true, updatedAt: true, resumIA: true },
    }),
  ]);
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  const hits: DriveFileHit[] = [];
  for (const r of ranked) {
    if (hits.length >= limit) break;
    const node = nodeById.get(r.id);
    const acc = accessMap.get(r.id);
    if (!node || !acc?.access.ok) continue;
    if (carpetaId && (r.id === carpetaId || !acc.chain.some((c) => c.id === carpetaId))) continue;
    hits.push({
      id: node.id,
      docType: "drive_node",
      nom: node.nom,
      tipus: node.tipus,
      ruta: acc.ruta,
      mimetype: node.mimetype,
      mida: node.mida != null ? Number(node.mida) : null,
      updatedAt: node.updatedAt.toISOString(),
      resumIA: snippet(node.resumIA),
      snippet: driveHitSnippet(ftById.get(r.id)?._formatted, DRIVE_SNIPPET_CHARS),
      coincidencia: r.sources,
      score: Math.round(r.score * 1000) / 1000,
    });
  }

  await auditToolCall(user, apiKeyId, "cerca_arxius", { query, carpetaId, resultCount: hits.length });
  return { hits };
}

export interface DriveListItem {
  id: string;
  nom: string;
  tipus: "FITXER" | "CARPETA";
  espai: "privat" | "comu" | "compartit_amb_mi";
  mimetype: string | null;
  mida: number | null;
  updatedAt: string;
  resumIA: string | null;
  numFills: number | null;
}

type ListRow = {
  id: string; nom: string; tipus: "FITXER" | "CARPETA"; esCompartit: boolean; ownerId: string | null;
  mimetype: string | null; mida: bigint | null; updatedAt: Date; resumIA: string | null;
  _count: { fills: number };
};

const LIST_SELECT = {
  id: true, nom: true, tipus: true, esCompartit: true, ownerId: true,
  mimetype: true, mida: true, updatedAt: true, resumIA: true,
  _count: { select: { fills: { where: { eliminat: false } } } },
} as const;

function toListItem(n: ListRow, userId: string, forcedEspai?: DriveListItem["espai"]): DriveListItem {
  return {
    id: n.id,
    nom: n.nom,
    tipus: n.tipus,
    espai: forcedEspai ?? (n.esCompartit ? "comu" : n.ownerId === userId ? "privat" : "compartit_amb_mi"),
    mimetype: n.mimetype,
    mida: n.mida != null ? Number(n.mida) : null,
    updatedAt: n.updatedAt.toISOString(),
    resumIA: snippet(n.resumIA),
    numFills: n.tipus === "CARPETA" ? n._count.fills : null,
  };
}

function sortListItems(items: DriveListItem[]): DriveListItem[] {
  return items.sort((a, b) =>
    a.tipus === b.tipus ? a.nom.localeCompare(b.nom, "ca") : a.tipus === "CARPETA" ? -1 : 1
  );
}

export async function llistarCarpeta(
  user: McpAuthUser,
  apiKeyId: string,
  input: { carpetaId?: string }
): Promise<{ carpeta: { id: string; nom: string; ruta: string } | null; elements: DriveListItem[]; truncat: boolean }> {
  await requireDriveAccess(user);
  const carpetaId = input.carpetaId?.trim() || undefined;

  if (!carpetaId) {
    // Arrel: el meu Drive + Espai Comú + elements compartits amb mi (USER/GRUP)
    const memberships = await prisma.grupMembre.findMany({ where: { userId: user.id }, select: { grupId: true } });
    const grupIds = memberships.map((m) => m.grupId);
    const [privats, comuns, shares] = await Promise.all([
      prisma.driveNode.findMany({
        where: { parentId: null, ownerId: user.id, esCompartit: false, eliminat: false, ...NOT_EXPLICIT_SECRET },
        select: LIST_SELECT, take: MAX_FOLDER_ITEMS + 1,
      }),
      prisma.driveNode.findMany({
        where: { parentId: null, esCompartit: true, eliminat: false, ...NOT_EXPLICIT_SECRET },
        select: LIST_SELECT, take: MAX_FOLDER_ITEMS + 1,
      }),
      prisma.driveShare.findMany({
        where: {
          OR: [
            { tipus: "USER", userId: user.id },
            ...(grupIds.length ? [{ tipus: "GRUP" as const, grupId: { in: grupIds } }] : []),
          ],
          AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }],
          node: { eliminat: false, esCompartit: false, OR: [{ ownerId: null }, { ownerId: { not: user.id } }] },
        },
        select: { nodeId: true },
        take: 200,
      }),
    ]);
    let compartits: DriveListItem[] = [];
    const sharedIds = Array.from(new Set(shares.map((s) => s.nodeId)));
    if (sharedIds.length) {
      const acc = await resolveDriveAccess(user, sharedIds);
      const liveIds = sharedIds.filter((id) => acc.get(id)?.access.ok);
      const rows = await prisma.driveNode.findMany({ where: { id: { in: liveIds } }, select: LIST_SELECT });
      compartits = rows.map((n) => toListItem(n, user.id, "compartit_amb_mi"));
    }
    const truncat = privats.length > MAX_FOLDER_ITEMS || comuns.length > MAX_FOLDER_ITEMS;
    const elements = [
      ...sortListItems(privats.slice(0, MAX_FOLDER_ITEMS).map((n) => toListItem(n, user.id, "privat"))),
      ...sortListItems(comuns.slice(0, MAX_FOLDER_ITEMS).map((n) => toListItem(n, user.id, "comu"))),
      ...sortListItems(compartits),
    ];
    await auditToolCall(user, apiKeyId, "llistar_carpeta", { carpetaId: null, resultCount: elements.length });
    return { carpeta: null, elements, truncat };
  }

  const folder = (await resolveDriveAccess(user, [carpetaId])).get(carpetaId);
  if (!folder?.access.ok || folder.chain[0]?.tipus !== "CARPETA") {
    await auditToolCall(user, apiKeyId, "llistar_carpeta", { carpetaId }, "FAILURE");
    throw driveNotFound("Carpeta");
  }

  // Mateix filtre que GET /api/drive/nodes: dins l'Espai Comú només elements
  // comuns; dins el Drive propi només els propis. Admin o accés per compartició
  // (USER/GRUP) veuen tots els fills vius de la carpeta.
  const via = folder.access.via;
  const where: Prisma.DriveNodeWhereInput = { parentId: carpetaId, eliminat: false, ...NOT_EXPLICIT_SECRET };
  if (via === "espai_comu") where.esCompartit = true;
  else if (via === "owner") Object.assign(where, { esCompartit: false, ownerId: user.id });

  const rows = await prisma.driveNode.findMany({
    where,
    orderBy: [{ tipus: "asc" }, { nom: "asc" }],
    select: LIST_SELECT,
    take: MAX_FOLDER_ITEMS + 1,
  });
  const truncat = rows.length > MAX_FOLDER_ITEMS;
  const elements = sortListItems(rows.slice(0, MAX_FOLDER_ITEMS).map((n) => toListItem(n, user.id)));
  const nom = folder.chain[0].nom;

  await auditToolCall(user, apiKeyId, "llistar_carpeta", { carpetaId, resultCount: elements.length });
  return { carpeta: { id: carpetaId, nom, ruta: folder.ruta }, elements, truncat };
}

async function obtenirDriveNode(user: McpAuthUser, apiKeyId: string, id: string, offset: number) {
  await requireDriveAccess(user);
  const resolved = (await resolveDriveAccess(user, [id])).get(id);
  if (!resolved?.access.ok) {
    await auditToolCall(user, apiKeyId, "obtenir_document", { docType: "drive_node", id }, "FAILURE");
    throw driveNotFound("Fitxer del Drive");
  }
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: {
      id: true, nom: true, tipus: true, mimetype: true, mida: true, tags: true,
      resumIA: true, paraulesClauIA: true, textExtret: true, processatIA: true,
      createdAt: true, updatedAt: true, eliminat: true,
    },
  });
  if (!node || node.eliminat) {
    await auditToolCall(user, apiKeyId, "obtenir_document", { docType: "drive_node", id }, "FAILURE");
    throw driveNotFound("Fitxer del Drive");
  }

  const page = paginateText(node.textExtret, offset, DRIVE_TEXT_PAGE_CHARS);

  await auditToolCall(user, apiKeyId, "obtenir_document", { docType: "drive_node", id, offset: page.offset });
  // Traça també al registre d'accés del node (visible al propietari a /access-log)
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DRIVE_NODE_VIEW",
    resource: "DriveNode",
    resourceId: id,
    details: { via: "mcp", apiKeyId, offset: page.offset },
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return {
    id: node.id,
    docType: "drive_node" as const,
    nom: node.nom,
    tipus: node.tipus,
    ruta: resolved.ruta,
    mimetype: node.mimetype,
    mida: node.mida != null ? Number(node.mida) : null,
    creatAt: node.createdAt.toISOString(),
    updatedAt: node.updatedAt.toISOString(),
    processatIA: node.processatIA,
    tags: node.tags,
    resumIA: node.resumIA,
    paraulesClauIA: node.paraulesClauIA,
    textExtret: page.text,
    textOffset: page.offset,
    textTotalCaracters: page.totalChars,
    textSeguentOffset: page.nextOffset,
    textTruncat: page.truncated,
  };
}
