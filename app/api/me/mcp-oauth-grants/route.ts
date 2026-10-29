import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { serialitzarAccesOAuth } from "@/lib/mcp-claus";

// ─── GET /api/me/mcp-oauth-grants ─────────────────────────────────────────────
// Llista les aplicacions OAuth (claude.ai, etc.) autoritzades per l'usuari, amb els permisos.
export async function GET() {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;

  const grants = await prisma.mcpOAuthToken.findMany({
    where: { userId: perm.session.user.id, revokedAt: null },
    select: {
      id: true, createdAt: true, accessTokenExpiresAt: true, refreshTokenExpiresAt: true, scope: true,
      client: { select: { id: true, clientName: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(grants.map(serialitzarAccesOAuth));
}
