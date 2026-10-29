import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { revokeAllTokensForUser } from "@/lib/mcp-oauth";
import { ClauMcpError, scopeAmbPermisos, serialitzarAccesOAuth, validarPermisosUsuari } from "@/lib/mcp-claus";

type Params = { params: { id: string } };

// ─── PATCH /api/me/mcp-oauth-grants/[id] ──────────────────────────────────────
// Canvia els permisos { ambits, municipis } d'un accés OAuth propi. Es desen al
// `scope` del token (els tokens renovats l'hereten).
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;
  const u = perm.session.user;
  const row = await prisma.mcpOAuthToken.findUnique({ where: { id: params.id }, select: { id: true, userId: true, revokedAt: true, scope: true, clientId: true } });
  if (!row || row.userId !== u.id || row.revokedAt) return errorResponse("Accés no trobat", "NOT_FOUND", 404);
  const body = (await req.json().catch(() => ({}))) as { permisos?: unknown };
  let scope: string;
  try {
    scope = scopeAmbPermisos(row.scope, await validarPermisosUsuari({ id: u.id, email: u.email, name: u.name ?? "", role: u.role }, body.permisos));
  } catch (e) {
    if (e instanceof ClauMcpError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
  const updated = await prisma.mcpOAuthToken.update({
    where: { id: row.id },
    data: { scope },
    select: { id: true, createdAt: true, accessTokenExpiresAt: true, refreshTokenExpiresAt: true, scope: true, client: { select: { id: true, clientName: true } } },
  });
  await audit({
    userId: u.id, userEmail: u.email, action: "MCP_OAUTH_GRANT_UPDATE", resource: "McpOAuthClient", resourceId: row.clientId,
    details: { scopeAnterior: row.scope, scope }, ipAddress: getClientIp(req), userAgent: getUserAgent(req), outcome: "SUCCESS", severity: "WARN",
  }).catch(() => null);
  return NextResponse.json(serialitzarAccesOAuth(updated));
}

// ─── DELETE /api/me/mcp-oauth-grants/[id] ─────────────────────────────────────
// Revoca un grant OAuth propi (autoservei).
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;

  await revokeAllTokensForUser(perm.session.user.id, params.id);
  return NextResponse.json({ ok: true });
}
