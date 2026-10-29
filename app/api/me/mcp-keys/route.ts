import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generateMcpApiKey, hashMcpApiKey, mcpApiKeyPrefix } from "@/lib/mcp-auth";
import { ClauMcpError, SEL_CLAU, caducitatDeDies, serialitzarClau, validarPermisosUsuari } from "@/lib/mcp-claus";
import { permisosAScope } from "@/lib/mcp-permisos";

// ─── GET /api/me/mcp-keys ─────────────────────────────────────────────────────
// Llista les claus MCP de l'usuari autenticat, amb els permisos (mai el hash ni la clau en clar).
export async function GET() {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;

  const keys = await prisma.mcpApiKey.findMany({
    where: { userId: perm.session.user.id },
    select: SEL_CLAU,
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(keys.map(serialitzarClau));
}

// ─── POST /api/me/mcp-keys ────────────────────────────────────────────────────
// Crea una nova clau amb el seu abast { name, permisos, caducitatDies? }.
// La clau en clar es retorna una única vegada.
export async function POST(req: NextRequest) {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;
  const u = perm.session.user;

  const body = (await req.json().catch(() => ({}))) as { name?: unknown; permisos?: unknown; caducitatDies?: unknown };
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  if (!name) return errorResponse("Cal indicar un nom per a la clau", "VALIDATION_ERROR", 400);
  if (body.permisos === undefined) return errorResponse("Cal indicar els permisos de la clau", "VALIDATION_ERROR", 400);

  let permisos;
  let expiresAt: Date | null;
  try {
    permisos = await validarPermisosUsuari({ id: u.id, email: u.email, name: u.name ?? "", role: u.role }, body.permisos);
    expiresAt = caducitatDeDies(body.caducitatDies);
  } catch (e) {
    if (e instanceof ClauMcpError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }

  const activeCount = await prisma.mcpApiKey.count({ where: { userId: u.id, revokedAt: null } });
  if (activeCount >= 10) {
    return errorResponse("Has arribat al límit de 10 claus actives. Revoca'n alguna abans de crear-ne una de nova.", "LIMIT_REACHED", 400);
  }

  const rawKey = generateMcpApiKey();
  const created = await prisma.mcpApiKey.create({
    data: {
      userId: u.id,
      name,
      keyPrefix: mcpApiKeyPrefix(rawKey),
      keyHash: await hashMcpApiKey(rawKey),
      permisos: permisos as unknown as Prisma.InputJsonValue,
      permisosAt: new Date(),
      expiresAt,
    },
    select: SEL_CLAU,
  });

  await audit({
    userId: u.id,
    userEmail: u.email,
    action: "MCP_APIKEY_CREATE",
    resource: "McpApiKey",
    resourceId: created.id,
    details: { name, abast: permisosAScope(permisos), expiresAt: expiresAt?.toISOString() ?? null },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ ...serialitzarClau(created), key: rawKey });
}
