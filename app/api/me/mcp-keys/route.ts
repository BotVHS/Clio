import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generateMcpApiKey, hashMcpApiKey, mcpApiKeyPrefix } from "@/lib/mcp-auth";

// ─── GET /api/me/mcp-keys ─────────────────────────────────────────────────────
// Llista les claus MCP de l'usuari autenticat (mai el hash ni la clau en clar).
export async function GET() {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;

  const keys = await prisma.mcpApiKey.findMany({
    where: { userId: perm.session.user.id },
    select: { id: true, name: true, keyPrefix: true, createdAt: true, lastUsedAt: true, revokedAt: true },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(keys);
}

// ─── POST /api/me/mcp-keys ────────────────────────────────────────────────────
// Crea una nova clau. La clau en clar es retorna una única vegada.
export async function POST(req: NextRequest) {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;

  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  if (!name) return errorResponse("Cal indicar un nom per a la clau", "VALIDATION_ERROR", 400);

  const activeCount = await prisma.mcpApiKey.count({
    where: { userId: perm.session.user.id, revokedAt: null },
  });
  if (activeCount >= 10) {
    return errorResponse("Has arribat al límit de 10 claus actives. Revoca'n alguna abans de crear-ne una de nova.", "LIMIT_REACHED", 400);
  }

  const rawKey = generateMcpApiKey();
  const created = await prisma.mcpApiKey.create({
    data: {
      userId: perm.session.user.id,
      name,
      keyPrefix: mcpApiKeyPrefix(rawKey),
      keyHash: await hashMcpApiKey(rawKey),
    },
    select: { id: true, name: true, keyPrefix: true, createdAt: true },
  });

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "MCP_APIKEY_CREATE",
    resource: "McpApiKey",
    resourceId: created.id,
    details: { name },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ ...created, key: rawKey });
}
