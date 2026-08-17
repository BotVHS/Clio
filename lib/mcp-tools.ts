/**
 * Eines MCP (Model Context Protocol) — accés de només lectura al corpus
 * d'intervencions parlamentàries, propostes de resolució i documents de la
 * Base de Coneixement (programa electoral, programa marc, notes de premsa...).
 *
 * Reaprofita la mateixa infraestructura que "Cerca IA" (lib/cerca-ia-core.ts,
 * lib/embeddings.ts): embeddings pre-calculats + similitud per cosinus.
 * Cada crida:
 *  1. Comprova el permís granular corresponent ("cerca-ia" o "coneixement", VIEW)
 *     de l'usuari propietari de la clau.
 *  2. Executa l'eina.
 *  3. Escriu una entrada d'auditoria (MCP_TOOL_CALL) sense contingut sensible.
 */

import { prisma } from "./prisma";
import { generateEmbedding } from "./embeddings";
import { cosineSimilarity } from "./vector-math";
import { hasPermission } from "./permissions";
import { audit } from "./audit-logger";
import type { McpAuthUser } from "./mcp-auth";

const MAX_LIMIT = 30;
const DEFAULT_LIMIT = 15;
const SNIPPET_CHARS = 600;

export class McpToolError extends Error {
  constructor(message: string, public code: "FORBIDDEN" | "NOT_FOUND" | "BAD_INPUT") {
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

  const [intervRows, prRows] = await Promise.all([
    docType === "proposta_resolucio"
      ? Promise.resolve([])
      : prisma.intervencio.findMany({
          where: { embeddingAt: { not: null } },
          select: {
            id: true, politic: true, data: true, tipusIntervencio: true,
            resum: true, textComplet: true, temesPrincipals: true, embedding: true,
            comissio: { select: { nom: true } },
          },
        }),
    docType === "intervencio"
      ? Promise.resolve([])
      : prisma.propostaResolucio.findMany({
          where: { embeddingAt: { not: null } },
          select: {
            id: true, titol: true, data: true, estat: true,
            resum: true, contingut: true, temesPrincipals: true, embedding: true,
          },
        }),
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
      score: cosineSimilarity(queryEmbedding, (r.embedding as number[]) || []),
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
      score: cosineSimilarity(queryEmbedding, (r.embedding as number[]) || []),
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

  const [rows, postRows] = await Promise.all([
    prisma.documentConeixement.findMany({
      where: { embeddingAt: { not: null }, ...(tipus ? { tipus } : {}) },
      select: { id: true, nom: true, tipus: true, contingut: true, temesPrincipals: true, embedding: true },
    }),
    // Els posts no tenen "tipus" de document (PROGRAMA_ELECTORAL...) — s'inclouen
    // sempre que l'usuari hi tingui accés, independentment del filtre `tipus`.
    canXarxesSocials
      ? prisma.postSocial.findMany({
          where: { enBaseConeixement: true, embeddingAt: { not: null } },
          select: {
            id: true, textPost: true, resumIA: true, temesIA: true, embedding: true,
            compte: { select: { nom: true, plataforma: true } },
          },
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
      score: cosineSimilarity(queryEmbedding, (r.embedding as number[]) || []),
    })),
    ...postRows.map((r) => ({
      id: r.id,
      docType: "post_social" as const,
      nom: `Post de ${r.compte.nom}`,
      tipus: r.compte.plataforma,
      extracte: snippet(r.resumIA || r.textPost),
      temesPrincipals: r.temesIA,
      score: cosineSimilarity(queryEmbedding, (r.embedding as number[]) || []),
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
  docType: "intervencio" | "proposta_resolucio" | "document_coneixement" | "post_social";
}

export async function obtenirDocument(
  user: McpAuthUser,
  apiKeyId: string,
  input: ObtenirDocumentInput
) {
  if (!input.id || !input.docType) {
    throw new McpToolError("Els paràmetres 'id' i 'docType' són obligatoris.", "BAD_INPUT");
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
