import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { permisosDesats, resumPermisos } from "@/lib/mcp-permisos";

// ─── GET /api/admin/mcp-keys ──────────────────────────────────────────────────
// Supervisió: llista les claus MCP de TOTS els usuaris (control de seguretat).
export async function GET() {
  const perm = await checkPermission("admin.mcp", "VIEW");
  if (!perm.ok) return perm.response;

  const keys = await prisma.mcpApiKey.findMany({
    select: {
      id: true, name: true, keyPrefix: true, createdAt: true, lastUsedAt: true, revokedAt: true, expiresAt: true, permisos: true,
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  // Mai el hash; els permisos, resumits (abast de cada clau)
  return NextResponse.json(keys.map(({ permisos, ...k }) => ({ ...k, resum: resumPermisos(permisosDesats(permisos)) })));
}
