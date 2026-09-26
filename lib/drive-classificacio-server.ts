/**
 * Etiquetes de confidencialitat del Drive: part amb BD (NOMÉS servidor).
 * La matriu de polítiques és a lib/drive-classificacio.ts (pura i testejada).
 */

import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { getAncestorChains } from "./drive-access";
import { getSubtree } from "./drive-tree";
import { audit, getClientIp, getUserAgent } from "./audit-logger";
import { getEmbeddingProvider } from "./embeddings";
import {
  DEFAULT_CLASSIFICACIO,
  allowExternalAI,
  allowMCP,
  allowTextProcessing,
  canFileRequest,
  canPublicLink,
  effectiveClassificacio,
  maxShareDays,
  policyMessage,
  type Classificacio,
  type DrivePolicyRule,
} from "./drive-classificacio";

/** Etiqueta efectiva de diversos nodes (1 query). Nodes inexistents → INTERN. */
export async function getEffectiveClassificacions(ids: readonly string[]): Promise<Map<string, Classificacio>> {
  const chains = await getAncestorChains(ids);
  const out = new Map<string, Classificacio>();
  for (const id of ids) out.set(id, effectiveClassificacio(chains.get(id) ?? []));
  return out;
}

export async function getEffectiveClassificacio(id: string): Promise<Classificacio> {
  return (await getEffectiveClassificacions([id])).get(id) ?? DEFAULT_CLASSIFICACIO;
}

/** Etiqueta que hereta un element nou dins `parentId` (null = arrel → INTERN). */
export async function getFolderClassificacio(parentId: string | null | undefined): Promise<Classificacio> {
  return parentId ? getEffectiveClassificacio(parentId) : DEFAULT_CLASSIFICACIO;
}

// ─── Bloquejos (resposta + auditoria) ────────────────────────────────────────

export interface PolicyBlockContext {
  rule: DrivePolicyRule;
  classificacio: Classificacio;
  nodeId?: string | null;
  user?: { id: string; email?: string | null } | null;
  req?: NextRequest | Request | null;
  details?: Record<string, unknown>;
  /** Missatge alternatiu (per defecte policyMessage) */
  message?: string;
  status?: number;
}

/** Audita DRIVE_POLICY_BLOCKED. No llença mai. */
export async function auditPolicyBlocked(ctx: PolicyBlockContext): Promise<void> {
  const req = ctx.req as NextRequest | null | undefined;
  await audit({
    userId: ctx.user?.id ?? null,
    userEmail: ctx.user?.email ?? null,
    action: "DRIVE_POLICY_BLOCKED",
    resource: "DriveNode",
    resourceId: ctx.nodeId ?? null,
    details: { rule: ctx.rule, classificacio: ctx.classificacio, anonymous: !ctx.user, ...(ctx.details ?? {}) },
    outcome: "FAILURE",
    severity: "WARN",
    ipAddress: req ? getClientIp(req) : null,
    userAgent: req ? getUserAgent(req) : null,
  }).catch(() => null);
}

/**
 * Audita el bloqueig i retorna la resposta d'error (403 per defecte):
 * { error, code: "POLICY_BLOCKED", rule, classificacio } — la UI en mostra `error`.
 */
export async function policyBlockedResponse(ctx: PolicyBlockContext): Promise<Response> {
  await auditPolicyBlocked(ctx);
  return Response.json(
    {
      error: ctx.message ?? policyMessage(ctx.rule, ctx.classificacio),
      code: "POLICY_BLOCKED",
      rule: ctx.rule,
      classificacio: ctx.classificacio,
    },
    { status: ctx.status ?? 403 }
  );
}

/**
 * Enllaços públics (/api/share/[token]/*): si l'etiqueta efectiva del node
 * servit (o de l'arrel compartida, que és un avantpassat) no permet enllaços
 * públics, es respon 404 (no es revela res) i s'audita. null = permès.
 */
export async function publicShareBlocked(
  nodeId: string,
  req: NextRequest | Request,
  details: Record<string, unknown> = {}
): Promise<Response | null> {
  const c = await getEffectiveClassificacio(nodeId);
  if (canPublicLink(c)) return null;
  await auditPolicyBlocked({ rule: "PUBLIC_LINK", classificacio: c, nodeId, req, details: { via: "public-share", ...details } });
  return Response.json({ error: "Aquest enllaç ja no està disponible", code: "NOT_FOUND" }, { status: 404 });
}

/** Ids (d'entre `ids`) que es poden servir per un enllaç públic. */
export async function filterPublicShareable(ids: readonly string[]): Promise<Set<string>> {
  const map = await getEffectiveClassificacions(ids);
  return new Set(ids.filter((id) => canPublicLink(map.get(id) ?? DEFAULT_CLASSIFICACIO)));
}

/** Sol·licitud de fitxers (pujada pública) sobre `nodeId`: null = permès. */
export async function fileRequestBlocked(
  nodeId: string,
  req: NextRequest | Request,
  user?: { id: string; email?: string | null } | null
): Promise<Response | null> {
  const c = await getEffectiveClassificacio(nodeId);
  if (canFileRequest(c)) return null;
  return policyBlockedResponse({ rule: "FILE_REQUEST", classificacio: c, nodeId, user, req });
}

// ─── IA ──────────────────────────────────────────────────────────────────────

export interface IaPolicy {
  classificacio: Classificacio;
  /** Es pot desar text extret / resum / embeddings / fragments */
  allowText: boolean;
  /** Es pot enviar contingut a proveïdors externs (Anthropic, embeddings OpenAI…) */
  allowExternal: boolean;
  /** Es poden generar embeddings (proveïdor local, o extern si allowExternal) */
  allowEmbeddings: boolean;
}

export function iaPolicyFor(c: Classificacio): IaPolicy {
  const allowExternal = allowExternalAI(c);
  const allowText = allowTextProcessing(c);
  return {
    classificacio: c,
    allowText,
    allowExternal,
    allowEmbeddings: allowText && (allowExternal || getEmbeddingProvider().provider === "ollama"),
  };
}

export async function iaPolicyForNode(nodeId: string): Promise<IaPolicy> {
  return iaPolicyFor(await getEffectiveClassificacio(nodeId));
}

/** La IA externa es pot usar per a tots aquests nodes? (p. ex. fonts d'un /ask) */
export async function allowExternalAIForNodes(ids: readonly string[]): Promise<boolean> {
  if (!ids.length) return true;
  const map = await getEffectiveClassificacions(ids);
  return ids.every((id) => allowExternalAI(map.get(id) ?? DEFAULT_CLASSIFICACIO));
}

/**
 * Esborra el text extret, resum, paraules clau, embedding i fragments (DriveChunk)
 * dels nodes indicats (etiqueta SECRET) i els reindexa a la cerca.
 */
export async function clearTextForNodes(ids: readonly string[]): Promise<number> {
  if (!ids.length) return 0;
  const [res] = await prisma.$transaction([
    prisma.driveNode.updateMany({
      where: { id: { in: [...ids] } },
      data: {
        textExtret: null,
        resumIA: null,
        paraulesClauIA: [],
        embedding: Prisma.DbNull,
        tagsSuggerits: [],
        processatIA: "PROCESSAT",
      },
    }),
    prisma.driveChunk.deleteMany({ where: { nodeId: { in: [...ids] } } }),
  ]);
  // Import dinàmic: drive-search → meilisearch (evita carregar-lo on no cal)
  const { indexDriveNodes } = await import("./drive-search");
  indexDriveNodes([...ids]).catch((err) => logger.warn({ err }, "[drive-classificacio] Error reindexant"));
  return res.count;
}

/**
 * Processament IA d'un node: si l'etiqueta és SECRET, n'esborra el text i
 * retorna true (qui crida ha de parar). Si no, retorna false.
 */
export async function skipIAForSecret(nodeId: string): Promise<boolean> {
  const c = await getEffectiveClassificacio(nodeId);
  if (allowTextProcessing(c)) return false;
  await clearTextForNodes([nodeId]);
  return true;
}

// ─── MCP ─────────────────────────────────────────────────────────────────────

/** Condició Prisma: excloure nodes amb etiqueta explícita SECRET (null inclòs). */
export const NOT_EXPLICIT_SECRET: Prisma.DriveNodeWhereInput = {
  OR: [{ classificacio: null }, { classificacio: { not: "SECRET" } }],
};

/** Condició Prisma per als llistats públics: sense etiqueta explícita CONFIDENCIAL/SECRET. */
export const PUBLIC_LISTABLE: Prisma.DriveNodeWhereInput = {
  OR: [{ classificacio: null }, { classificacio: { in: ["PUBLIC", "INTERN"] } }],
};

export function mcpVisible(c: Classificacio): boolean {
  return allowMCP(c);
}

// ─── Canvi d'etiqueta: efectes col·laterals ─────────────────────────────────

/**
 * Després de canviar l'etiqueta d'un node (efectiva `after`):
 *  - comparticions USER/GRUP del subarbre sense caducitat o més llargues que
 *    el màxim → s'escurcen al màxim (CONFIDENCIAL 90 dies, SECRET 30);
 *  - SECRET: s'esborra el text extret/fragments del subarbre;
 *  - s'encua el xifratge en repòs dels fitxers del subarbre (segon pla).
 * (Els enllaços públics existents deixen de funcionar sols: les rutes
 * públiques comproven l'etiqueta efectiva a cada accés.)
 */
export async function applyClassificacioEffects(nodeId: string, after: Classificacio): Promise<{
  sharesCapped: number;
  textCleared: number;
  subtreeIds: string[];
}> {
  const subtree = await getSubtree([nodeId]);
  const ids = subtree.map((r) => r.id);
  const eff = await getEffectiveClassificacions(ids);
  let sharesCapped = 0;
  const max = maxShareDays(after);
  if (max !== null) {
    const limit = new Date(Date.now() + max * 24 * 60 * 60 * 1000);
    // Cada node del subarbre té com a mínim `after` (la més alta de la cadena)
    const res = await prisma.driveShare.updateMany({
      where: {
        nodeId: { in: ids },
        tipus: { in: ["USER", "GRUP"] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: limit } }],
      },
      data: { expiresAt: limit },
    });
    sharesCapped = res.count;
  }
  const secretIds = ids.filter((id) => !allowTextProcessing(eff.get(id) ?? DEFAULT_CLASSIFICACIO));
  const textCleared = secretIds.length ? await clearTextForNodes(secretIds) : 0;
  return { sharesCapped, textCleared, subtreeIds: ids };
}
