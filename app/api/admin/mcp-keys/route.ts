import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";

// ─── GET /api/admin/mcp-keys ──────────────────────────────────────────────────
// Supervisió: llista les claus MCP de TOTS els usuaris (control de seguretat).
export async function GET() {
  const perm = await checkPermission("admin.mcp", "VIEW");
  if (!perm.ok) return perm.response;

  const keys = await prisma.mcpApiKey.findMany({
    select: {
      id: true, name: true, keyPrefix: true, createdAt: true, lastUsedAt: true, revokedAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(keys);
}
