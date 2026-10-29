import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { ClauMcpError, SEL_CLAU, caducitatDeDies, serialitzarClau, validarPermisosUsuari } from "@/lib/mcp-claus";
import { permisosAScope, permisosDesats } from "@/lib/mcp-permisos";

type Params = { params: { id: string } };

async function clauPropia(userId: string, id: string) {
  const key = await prisma.mcpApiKey.findUnique({ where: { id }, select: { ...SEL_CLAU, userId: true } });
  return key && key.userId === userId ? key : null;
}

// ─── GET /api/me/mcp-keys/[id] ────────────────────────────────────────────────
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;
  const key = await clauPropia(perm.session.user.id, params.id);
  if (!key) return errorResponse("Clau no trobada", "NOT_FOUND", 404);
  return NextResponse.json(serialitzarClau(key));
}

// ─── PATCH /api/me/mcp-keys/[id] ──────────────────────────────────────────────
// Modifica el nom, els permisos { ambits, municipis } o la caducitat d'una clau
// pròpia activa. Els canvis s'apliquen a la següent petició de la clau.
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;
  const u = perm.session.user;
  const key = await clauPropia(u.id, params.id);
  if (!key) return errorResponse("Clau no trobada", "NOT_FOUND", 404);
  if (key.revokedAt) return errorResponse("La clau està revocada", "VALIDATION_ERROR", 400);

  const body = (await req.json().catch(() => ({}))) as { name?: unknown; permisos?: unknown; caducitatDies?: unknown };
  const data: Prisma.McpApiKeyUpdateInput = {};
  try {
    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
      if (!name) throw new ClauMcpError("El nom no pot ser buit");
      data.name = name;
    }
    if (body.permisos !== undefined) {
      const p = await validarPermisosUsuari({ id: u.id, email: u.email, name: u.name ?? "", role: u.role }, body.permisos);
      data.permisos = p as unknown as Prisma.InputJsonValue;
      data.permisosAt = new Date();
    }
    if (body.caducitatDies !== undefined) data.expiresAt = caducitatDeDies(body.caducitatDies);
  } catch (e) {
    if (e instanceof ClauMcpError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
  if (!Object.keys(data).length) return errorResponse("No hi ha cap canvi", "VALIDATION_ERROR", 400);

  const updated = await prisma.mcpApiKey.update({ where: { id: key.id }, data, select: SEL_CLAU });
  await audit({
    userId: u.id,
    userEmail: u.email,
    action: "MCP_APIKEY_UPDATE",
    resource: "McpApiKey",
    resourceId: key.id,
    details: {
      name: updated.name,
      abastAnterior: permisosAScope(permisosDesats(key.permisos)),
      abast: permisosAScope(permisosDesats(updated.permisos)),
      expiresAt: updated.expiresAt?.toISOString() ?? null,
    },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "WARN",
  }).catch(() => null);
  return NextResponse.json(serialitzarClau(updated));
}

// ─── DELETE /api/me/mcp-keys/[id] ─────────────────────────────────────────────
// Revoca una clau pròpia (mai la de ningú altre).
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;

  const key = await clauPropia(perm.session.user.id, params.id);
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
    details: { name: key.name },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ ok: true });
}
