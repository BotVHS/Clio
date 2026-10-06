/**
 * Autorització de la gestió de membres d'un grup (rutes
 * /api/admin/grups/[id]/membres). NOMÉS servidor.
 *
 *  - Admin global o permís admin.grups EDIT → qualsevol grup.
 *  - ADMIN_GRUP del grup → només aquell grup, i sense deixar-lo sense cap admin.
 */

import { esAdminOMaster } from "./roles";
import type { NextRequest } from "next/server";
import type { Role } from "@prisma/client";
import { auth } from "./auth";
import { prisma } from "./prisma";
import { errorResponse } from "./api-utils";
import { hasPermission } from "./permissions";
import { audit, getClientIp, getUserAgent } from "./audit-logger";
import { canManageGrupMembers, parseRolGrup, wouldLeaveGrupWithoutAdmin, type RolGrupValue } from "./grup-roles-core";
import { getRolAlGrup } from "./grup-roles";

interface SessionUser {
  id: string;
  role?: string | null;
  mcpOnly?: boolean | null;
}

export async function authorizeGrup(user: SessionUser, grupId: string): Promise<{ ok: boolean; global: boolean }> {
  const global = esAdminOMaster(user.role) || (await hasPermission(user.id, user.role as Role, "admin.grups", "EDIT"));
  if (global) return { ok: true, global: true };
  if (user.mcpOnly) return { ok: false, global: false };
  const rolAlGrup = await getRolAlGrup(user.id, grupId);
  return { ok: canManageGrupMembers({ globalAdmin: false, rolAlGrup }), global: false };
}

export function rolFromBody(v: unknown): RolGrupValue | null {
  return parseRolGrup(v);
}

/** true si el canvi deixaria el grup sense cap ADMIN_GRUP. */
export async function guardLastGrupAdmin(
  grupId: string,
  targetUserId: string,
  change: { remove?: boolean; newRol?: RolGrupValue | null }
): Promise<boolean> {
  const admins = await prisma.grupMembre.findMany({ where: { grupId, rol: "ADMIN_GRUP" }, select: { userId: true } });
  return wouldLeaveGrupWithoutAdmin(admins.map((a) => a.userId), targetUserId, change);
}

type Ctx = { params: Promise<{ id: string }> };

/** GET: membres del grup amb el seu rol (per a l'ADMIN_GRUP, que no veu /api/admin/grups). */
export async function grupMembresGET(_req: NextRequest, { params }: Ctx): Promise<Response> {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const { id: grupId } = await params;
  const authz = await authorizeGrup(session.user, grupId);
  if (!authz.ok) return errorResponse("Sense permisos", "FORBIDDEN", 403);
  const membres = await prisma.grupMembre.findMany({
    where: { grupId },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  });
  return Response.json(membres);
}

/** PATCH { userId, rol }: canvia el rol de grup d'un membre. */
export async function grupMembrePATCH(req: NextRequest, { params }: Ctx): Promise<Response> {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const { id: grupId } = await params;
  const authz = await authorizeGrup(session.user, grupId);
  if (!authz.ok) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  let body: { userId?: unknown; rol?: unknown };
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const userId = typeof body.userId === "string" ? body.userId : "";
  const rol = parseRolGrup(body.rol);
  if (!userId || !rol) return errorResponse("Cal indicar userId i un rol vàlid", "VALIDATION_ERROR", 400);

  const current = await prisma.grupMembre.findUnique({ where: { grupId_userId: { grupId, userId } }, select: { rol: true } });
  if (!current) return errorResponse("No és membre del grup", "NOT_FOUND", 404);
  if (!authz.global && (await guardLastGrupAdmin(grupId, userId, { newRol: rol }))) {
    return errorResponse("El grup no pot quedar sense cap administrador", "CONFLICT", 409);
  }

  const membre = await prisma.grupMembre.update({
    where: { grupId_userId: { grupId, userId } },
    data: { rol },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GRUP_MEMBRE_ROL", resource: "Grup", resourceId: grupId,
    details: { targetUserId: userId, from: current.rol, to: rol, viaAdminGrup: !authz.global },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json(membre);
}
