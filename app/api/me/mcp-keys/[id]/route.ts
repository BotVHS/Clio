import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── DELETE /api/me/mcp-keys/[id] ─────────────────────────────────────────────
// Revoca una clau pròpia (mai la de ningú altre).
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;

  const key = await prisma.mcpApiKey.findUnique({ where: { id: params.id } });
  if (!key || key.userId !== perm.session.user.id) {
    return errorResponse("Clau no trobada", "NOT_FOUND", 404);
  }

  if (!key.revokedAt) {
    await prisma.mcpApiKey.update({ where: { id: params.id }, data: { revokedAt: new Date() } });
  }

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "MCP_APIKEY_REVOKE",
    resource: "McpApiKey",
    resourceId: params.id,
    details: { name: key.name },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ ok: true });
}
