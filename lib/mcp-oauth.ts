/**
 * OAuth 2.1 per al servidor MCP (RFC 8414/9728/7591 + PKCE S256, RFC 7009).
 *
 * Implementació manual (no el router Express del SDK — incompatible amb els Route
 * Handlers Web Standard de Next.js): reutilitzem només els esquemes Zod purs de
 * `@modelcontextprotocol/sdk/shared/auth.js` per validar/tipar, i Prisma per persistir
 * (McpOAuthClient/Code/Token, veure prisma/schema.prisma).
 *
 * Conviu amb les claus API personals (lib/mcp-auth.ts, McpApiKey): els tokens
 * emesos aquí porten el prefix `clio_oat_` (access) / `clio_ort_` (refresh) per
 * distingir-los dels `clio_mcp_` a `authenticateMcpRequest`.
 *
 * Aquest servidor és alhora Authorization Server i Resource Server: els tokens
 * són opacs (no JWT) i només tenen sentit contra la nostra pròpia taula, cosa
 * que ja els lliga al recurs — no calen claims `aud`.
 */

import { randomBytes, createHash } from "crypto";
import { hash as bcryptHash, compare as bcryptCompare } from "bcryptjs";
import { NextResponse } from "next/server";
import { OAuthClientMetadataSchema, type OAuthClientMetadata } from "@modelcontextprotocol/sdk/shared/auth.js";
import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import type { Role } from "@prisma/client";

export const OAUTH_ACCESS_TOKEN_PREFIX = "clio_oat_";
const ACCESS_TOKEN_PREFIX = OAUTH_ACCESS_TOKEN_PREFIX;
const REFRESH_TOKEN_PREFIX = "clio_ort_";
const AUTH_CODE_PREFIX = "clio_ac_";

const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hora
const REFRESH_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 dies
const AUTH_CODE_TTL_MS = 5 * 60 * 1000; // 5 minuts

export type OAuthErrorCode =
  | "invalid_request" | "invalid_client" | "invalid_grant"
  | "unauthorized_client" | "unsupported_grant_type" | "invalid_scope"
  | "invalid_client_metadata" | "server_error";

export class OAuthError extends Error {
  constructor(public code: OAuthErrorCode, message: string, public status = 400) {
    super(message);
  }
}

/** Formata qualsevol error com a resposta JSON amb la forma que exigeix l'espec OAuth. */
export function oauthErrorResponse(e: unknown): NextResponse {
  if (e instanceof OAuthError) {
    return NextResponse.json(
      { error: e.code, error_description: e.message },
      { status: e.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.json(
    { error: "server_error", error_description: "Error intern" },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}

function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

function isAllowedRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.protocol === "https:") return true;
    // Clients locals (Claude Desktop, eines de desenvolupament) via loopback
    if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) return true;
    return false;
  } catch {
    return false;
  }
}

// ─── Registre dinàmic de client (RFC 7591) ───────────────────────────────────

export interface RegisteredClient {
  client_id: string;
  client_secret: string;
  client_id_issued_at: number;
  client_secret_expires_at: number; // 0 = no expira
  redirect_uris: string[];
  client_name?: string;
  token_endpoint_auth_method: string;
  grant_types: string[];
  response_types: string[];
}

export async function registerClient(rawMetadata: unknown): Promise<RegisteredClient> {
  let metadata: OAuthClientMetadata;
  try {
    metadata = OAuthClientMetadataSchema.parse(rawMetadata);
  } catch (e) {
    throw new OAuthError("invalid_client_metadata", `Metadades de client invàlides: ${String(e)}`);
  }

  const redirectUris = metadata.redirect_uris.map(String);
  if (redirectUris.length === 0) {
    throw new OAuthError("invalid_client_metadata", "Cal com a mínim un redirect_uri.");
  }
  if (!redirectUris.every(isAllowedRedirectUri)) {
    throw new OAuthError("invalid_client_metadata", "Tots els redirect_uris han de ser https:// (o http://localhost per a desenvolupament).");
  }

  const clientSecret = randomToken(32);
  const clientSecretHash = await bcryptHash(clientSecret, 12);

  const client = await prisma.mcpOAuthClient.create({
    data: {
      clientSecretHash,
      redirectUris,
      clientName: metadata.client_name ?? null,
      tokenEndpointAuthMethod: "client_secret_post",
      grantTypes: ["authorization_code", "refresh_token"],
    },
  });

  await audit({
    action: "MCP_OAUTH_CLIENT_REGISTER",
    resource: "McpOAuthClient",
    resourceId: client.id,
    details: { clientName: metadata.client_name, redirectUris: redirectUris.length },
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return {
    client_id: client.id,
    client_secret: clientSecret,
    client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
    client_secret_expires_at: 0,
    redirect_uris: client.redirectUris,
    client_name: client.clientName ?? undefined,
    token_endpoint_auth_method: client.tokenEndpointAuthMethod,
    grant_types: client.grantTypes,
    response_types: ["code"],
  };
}

export async function getClient(clientId: string) {
  return prisma.mcpOAuthClient.findUnique({ where: { id: clientId } });
}

async function requireClientAuth(clientId: string, clientSecret: string | undefined | null) {
  const client = await getClient(clientId);
  if (!client) {
    throw new OAuthError("invalid_client", "Client desconegut.", 401);
  }
  if (!clientSecret || !(await bcryptCompare(clientSecret, client.clientSecretHash))) {
    await audit({
      action: "MCP_OAUTH_AUTH_FAILED",
      resource: "McpOAuthClient",
      resourceId: clientId,
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    throw new OAuthError("invalid_client", "Client secret invàlid.", 401);
  }
  return client;
}

// ─── Autorització (consentiment ja concedit per l'usuari a /oauth/consent) ──

export interface CreateAuthorizationCodeInput {
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scope?: string;
  resource?: string;
}

export async function createAuthorizationCode(input: CreateAuthorizationCodeInput): Promise<string> {
  const client = await getClient(input.clientId);
  if (!client) throw new OAuthError("invalid_client", "Client desconegut.", 400);
  if (!client.redirectUris.includes(input.redirectUri)) {
    throw new OAuthError("invalid_request", "redirect_uri no registrat per a aquest client.");
  }

  const code = AUTH_CODE_PREFIX + randomToken(32);
  await prisma.mcpOAuthCode.create({
    data: {
      code,
      clientId: input.clientId,
      userId: input.userId,
      redirectUri: input.redirectUri,
      codeChallenge: input.codeChallenge,
      scope: input.scope ?? null,
      resource: input.resource ?? null,
      expiresAt: new Date(Date.now() + AUTH_CODE_TTL_MS),
    },
  });

  return code;
}

// ─── Bescanvi de codi / refresh token per tokens ────────────────────────────

export interface OAuthTokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token?: string;
  scope?: string;
}

async function issueTokens(clientId: string, userId: string, scope: string | null): Promise<OAuthTokenResponse> {
  const accessToken = ACCESS_TOKEN_PREFIX + randomToken(32);
  const refreshToken = REFRESH_TOKEN_PREFIX + randomToken(32);
  const now = Date.now();

  await prisma.mcpOAuthToken.create({
    data: {
      accessTokenHash: sha256Hex(accessToken),
      refreshTokenHash: sha256Hex(refreshToken),
      clientId,
      userId,
      scope,
      accessTokenExpiresAt: new Date(now + ACCESS_TOKEN_TTL_MS),
      refreshTokenExpiresAt: new Date(now + REFRESH_TOKEN_TTL_MS),
    },
  });

  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    refresh_token: refreshToken,
    scope: scope ?? undefined,
  };
}

export interface ExchangeAuthorizationCodeInput {
  clientId: string;
  clientSecret: string | undefined;
  code: string;
  codeVerifier: string | undefined;
  redirectUri: string | undefined;
}

export async function exchangeAuthorizationCode(input: ExchangeAuthorizationCodeInput): Promise<OAuthTokenResponse> {
  await requireClientAuth(input.clientId, input.clientSecret);

  const codeRow = await prisma.mcpOAuthCode.findUnique({ where: { code: input.code } });
  if (!codeRow || codeRow.clientId !== input.clientId) {
    throw new OAuthError("invalid_grant", "Codi d'autorització invàlid.");
  }
  // Un sol ús: l'esborrem abans de validar la resta perquè mai es pugui reutilitzar,
  // ni tan sols si la resta de la validació falla.
  await prisma.mcpOAuthCode.delete({ where: { code: input.code } }).catch(() => null);

  if (codeRow.expiresAt.getTime() < Date.now()) {
    throw new OAuthError("invalid_grant", "Codi d'autorització expirat.");
  }
  if (codeRow.redirectUri !== input.redirectUri) {
    throw new OAuthError("invalid_grant", "redirect_uri no coincideix amb el de l'autorització.");
  }
  if (!input.codeVerifier) {
    throw new OAuthError("invalid_request", "code_verifier (PKCE) obligatori.");
  }
  const expectedChallenge = createHash("sha256").update(input.codeVerifier).digest("base64url");
  if (expectedChallenge !== codeRow.codeChallenge) {
    throw new OAuthError("invalid_grant", "code_verifier (PKCE) invàlid.");
  }

  const tokens = await issueTokens(input.clientId, codeRow.userId, codeRow.scope);

  await audit({
    userId: codeRow.userId,
    action: "MCP_OAUTH_TOKEN_ISSUE",
    resource: "McpOAuthClient",
    resourceId: input.clientId,
    details: { grantType: "authorization_code" },
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return tokens;
}

export interface ExchangeRefreshTokenInput {
  clientId: string;
  clientSecret: string | undefined;
  refreshToken: string;
}

export async function exchangeRefreshToken(input: ExchangeRefreshTokenInput): Promise<OAuthTokenResponse> {
  await requireClientAuth(input.clientId, input.clientSecret);

  const hash = sha256Hex(input.refreshToken);
  const tokenRow = await prisma.mcpOAuthToken.findUnique({ where: { refreshTokenHash: hash } });
  if (
    !tokenRow ||
    tokenRow.clientId !== input.clientId ||
    tokenRow.revokedAt ||
    !tokenRow.refreshTokenExpiresAt ||
    tokenRow.refreshTokenExpiresAt.getTime() < Date.now()
  ) {
    throw new OAuthError("invalid_grant", "Refresh token invàlid o expirat.");
  }

  // Rotació: revoca el token anterior i n'emet un de nou
  await prisma.mcpOAuthToken.update({ where: { id: tokenRow.id }, data: { revokedAt: new Date() } });
  const tokens = await issueTokens(input.clientId, tokenRow.userId, tokenRow.scope);

  await audit({
    userId: tokenRow.userId,
    action: "MCP_OAUTH_TOKEN_REFRESH",
    resource: "McpOAuthClient",
    resourceId: input.clientId,
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return tokens;
}

// ─── Verificació d'access token (usada per lib/mcp-auth.ts) ────────────────

export interface OAuthTokenVerifyResult {
  user: { id: string; email: string; name: string; role: Role };
  tokenId: string;
  scope: string | null;
}

export async function verifyOAuthAccessToken(rawToken: string): Promise<OAuthTokenVerifyResult | null> {
  const hash = sha256Hex(rawToken);
  const row = await prisma.mcpOAuthToken.findUnique({
    where: { accessTokenHash: hash },
    include: { user: { select: { id: true, email: true, name: true, role: true, active: true } } },
  });
  if (!row || row.revokedAt || row.accessTokenExpiresAt.getTime() < Date.now() || !row.user.active) {
    return null;
  }
  return { user: { id: row.user.id, email: row.user.email, name: row.user.name, role: row.user.role }, tokenId: row.id, scope: row.scope };
}

// ─── Revocació (RFC 7009) ────────────────────────────────────────────────────

export async function revokeOAuthToken(clientId: string, clientSecret: string | undefined, token: string): Promise<void> {
  await requireClientAuth(clientId, clientSecret);

  const hash = sha256Hex(token);
  const row = await prisma.mcpOAuthToken.findFirst({
    where: { clientId, OR: [{ accessTokenHash: hash }, { refreshTokenHash: hash }] },
  });
  // RFC 7009: sempre respondre èxit encara que el token no existeixi o ja estigui revocat
  if (!row || row.revokedAt) return;

  await prisma.mcpOAuthToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  await audit({
    userId: row.userId,
    action: "MCP_OAUTH_TOKEN_REVOKE",
    resource: "McpOAuthClient",
    resourceId: clientId,
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);
}

/** Revoca tots els tokens actius d'un usuari per a un client concret (autoservei des de /compte/mcp). */
export async function revokeAllTokensForUser(userId: string, tokenId: string): Promise<void> {
  const row = await prisma.mcpOAuthToken.findUnique({ where: { id: tokenId } });
  if (!row || row.userId !== userId) return;
  await prisma.mcpOAuthToken.update({ where: { id: tokenId }, data: { revokedAt: new Date() } });
  await audit({
    userId,
    action: "MCP_OAUTH_TOKEN_REVOKE",
    resource: "McpOAuthClient",
    resourceId: row.clientId,
    details: { selfService: true },
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);
}
