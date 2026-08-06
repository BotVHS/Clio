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
import { checkRateLimit } from "./rate-limit";
import { audit, getClientIp, getUserAgent } from "./audit-logger";
import { verifyOAuthAccessToken, OAUTH_ACCESS_TOKEN_PREFIX } from "./mcp-oauth";
import type { Role } from "@prisma/client";
import type { NextRequest } from "next/server";

export const MCP_KEY_PREFIX = "clio_mcp_";
const PREFIX_LOOKUP_LEN = 16; // "clio_mcp_" + 7 caràcters aleatoris, prou per acotar candidats

export interface McpAuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface McpAuthResult {
  user: McpAuthUser;
  apiKeyId: string;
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
    const rl = checkRateLimit(`mcp-auth:${ipAddress}`, 30, 60_000);
    if (!rl.allowed) return null;
  }

  if (rawKey.startsWith(OAUTH_ACCESS_TOKEN_PREFIX)) {
    const result = await verifyOAuthAccessToken(rawKey);
    if (result) return { user: result.user, apiKeyId: result.tokenId };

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
    where: { keyPrefix: prefix, revokedAt: null },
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

/** Rate limit per crida d'eina MCP, per clau (evita costos descontrolats d'embeddings/LLM). */
export function checkMcpToolRateLimit(apiKeyId: string): boolean {
  return checkRateLimit(`mcp-tool:${apiKeyId}`, 60, 60_000).allowed;
}
