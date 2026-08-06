import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── DELETE /api/admin/mcp-keys/[id] ──────────────────────────────────────────
// Supervisió: revoca la clau MCP de qualsevol usuari.
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("admin.mcp", "EDIT");
  if (!perm.ok) return perm.response;

  const key = await prisma.mcpApiKey.findUnique({ where: { id: params.id } });
  if (!key) return errorResponse("Clau no trobada", "NOT_FOUND", 404);

  if (!key.revokedAt) {
    await prisma.mcpApiKey.update({ where: { id: params.id }, data: { revokedAt: new Date() } });
  }

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "MCP_APIKEY_REVOKE",
    resource: "McpApiKey",
    resourceId: params.id,
    details: { name: key.name, revokedByAdmin: true, ownerId: key.userId },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "WARN",
  }).catch(() => null);

  return NextResponse.json({ ok: true });
}
