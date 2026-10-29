/**
 * Autenticació de peticions MCP (Model Context Protocol).
 *
 * Dos mecanismes conviuen, distingits pel prefix del Bearer token:
 *  - `clio_mcp_...` — clau API personal (aquest fitxer). Cada usuari en genera
 *    una des de "El meu compte → MCP"; en BD només es guarda el hash (bcrypt)
 *    i un prefix curt per identificar-la a la UI. Pensada per a Claude Code/Desktop.
 *  - `clio_oat_...` — access token OAuth 2.1 (lib/mcp-oauth.ts), emès després
 *    del flux d'autorització/consentiment. Pensat per a claude.ai web.
 *
 * En ambdós casos, el token actua "en nom de" l'usuari propietari: els permisos
 * granulars (lib/permissions.ts) s'apliquen exactament igual que si l'usuari
 * hagués iniciat sessió a l'app.
 */

import { randomBytes } from "crypto";
import { compare, hash } from "bcryptjs";
import { prisma } from "./prisma";
import { checkRateLimitDistribuit } from "./rate-limit";
import { audit, getClientIp, getUserAgent } from "./audit-logger";
import { verifyOAuthAccessToken, OAUTH_ACCESS_TOKEN_PREFIX } from "./mcp-oauth";
import { permisosDesats, scopeAPermisos, type PermisosMcp } from "./mcp-permisos";
import type { Role } from "@prisma/client";
import type { NextRequest } from "next/server";

export const MCP_KEY_PREFIX = "clio_mcp_";
/**
 * Caràcters de la clau desats en clar per trobar-la sense provar bcrypt contra
 * totes: "clio_mcp_" + 16 aleatoris (96 bits), de manera que en la pràctica hi
 * ha un sol candidat. Les claus antigues es van desar amb 16 (7 aleatoris).
 */
const PREFIX_LOOKUP_LEN = 25;
const PREFIX_LOOKUP_LEN_ANTIC = 16;

export interface McpAuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface McpAuthResult {
  user: McpAuthUser;
  apiKeyId: string;
  /** Abast de la clau o de l'accés OAuth (restringeix els permisos de l'usuari) */
  permisos: PermisosMcp;
  tipus: "CLAU" | "OAUTH";
}

/** Genera una nova clau en clar amb el format clio_mcp_<32 bytes base62-ish>. */
export function generateMcpApiKey(): string {
  return MCP_KEY_PREFIX + randomBytes(24).toString("base64url");
}

export async function hashMcpApiKey(rawKey: string): Promise<string> {
  return hash(rawKey, 12);
}

export function mcpApiKeyPrefix(rawKey: string): string {
  return rawKey.slice(0, PREFIX_LOOKUP_LEN);
}

/**
 * Autentica una petició HTTP a /api/mcp via `Authorization: Bearer <token>`.
 * Accepta tant claus API (`clio_mcp_...`) com access tokens OAuth (`clio_oat_...`).
 * Retorna null si el token és absent, mal format, no coincideix, ha expirat o
 * ha estat revocat. Mai llança excepcions.
 */
export async function authenticateMcpRequest(req: NextRequest | Request): Promise<McpAuthResult | null> {
  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const rawKey = match?.[1]?.trim();

  const ipAddress = "headers" in req ? getClientIp(req as NextRequest) : null;
  const userAgent = "headers" in req ? getUserAgent(req as NextRequest) : null;

  if (!rawKey) return null;

  // Limita els intents d'autenticació per IP per evitar força bruta sobre l'endpoint
  if (ipAddress) {
    const rl = await checkRateLimitDistribuit(`mcp-auth:${ipAddress}`, 30, 60_000);
    if (!rl.allowed) return null;
  }

  if (rawKey.startsWith(OAUTH_ACCESS_TOKEN_PREFIX)) {
    const result = await verifyOAuthAccessToken(rawKey);
    if (result) return { user: result.user, apiKeyId: result.tokenId, permisos: scopeAPermisos(result.scope), tipus: "OAUTH" };

    await audit({
      action: "MCP_OAUTH_AUTH_FAILED",
      resource: "McpOAuthToken",
      ipAddress,
      userAgent,
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    return null;
  }

  if (!rawKey.startsWith(MCP_KEY_PREFIX)) {
    return null;
  }

  const prefix = mcpApiKeyPrefix(rawKey);
  const candidates = await prisma.mcpApiKey.findMany({
    where: { keyPrefix: { in: [prefix, rawKey.slice(0, PREFIX_LOOKUP_LEN_ANTIC)] }, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    include: { user: { select: { id: true, email: true, name: true, role: true, active: true } } },
  });

  for (const candidate of candidates) {
    const matches = await compare(rawKey, candidate.keyHash);
    if (matches && candidate.user.active) {
      // Fire-and-forget: no bloquegem la resposta per actualitzar lastUsedAt
      prisma.mcpApiKey
        .update({ where: { id: candidate.id }, data: { lastUsedAt: new Date() } })
        .catch(() => null);

      return {
        user: {
          id: candidate.user.id,
          email: candidate.user.email,
          name: candidate.user.name,
          role: candidate.user.role,
        },
        apiKeyId: candidate.id,
        permisos: permisosDesats(candidate.permisos),
        tipus: "CLAU",
      };
    }
  }

  await audit({
    action: "MCP_AUTH_FAILED",
    resource: "McpApiKey",
    details: { prefix },
    ipAddress,
    userAgent,
    outcome: "FAILURE",
    severity: "WARN",
  }).catch(() => null);

  return null;
}

/** Límits per clau (evita costos descontrolats d'embeddings/LLM): crides per minut i escriptures per minut. */
export const MCP_LIMIT_CRIDES = 60;
export const MCP_LIMIT_ESCRIPTURES = 30;

/**
 * Rate limit per crida d'eina MCP, per clau, compartit entre instàncies (Redis).
 * L'aplica l'embolcall comú (lib/mcp-registre.ts) a totes les eines.
 */
export async function checkMcpToolRateLimit(apiKeyId: string, escriptura = false): Promise<{ ok: boolean; motiu?: string; resetAt?: number }> {
  const r = await checkRateLimitDistribuit(`mcp-tool:${apiKeyId}`, MCP_LIMIT_CRIDES, 60_000);
  if (!r.allowed) return { ok: false, motiu: `Límit de ${MCP_LIMIT_CRIDES} crides per minut superat`, resetAt: r.resetAt };
  if (escriptura) {
    const w = await checkRateLimitDistribuit(`mcp-write:${apiKeyId}`, MCP_LIMIT_ESCRIPTURES, 60_000);
    if (!w.allowed) return { ok: false, motiu: `Límit de ${MCP_LIMIT_ESCRIPTURES} escriptures per minut superat`, resetAt: w.resetAt };
  }
  return { ok: true };
}
