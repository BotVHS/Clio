import { esAdminOMaster } from "@/lib/roles";
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { prisma } from "@/lib/prisma";
import {
  getEffectivePermissions,
  setUserPermissions,
  copyUserPermissions,
  resetUserPermissions,
} from "@/lib/permissions";
import {
  isValidPermissionKey,
  isValidLevelForKey,
  type PermLevel,
} from "@/lib/permissions-catalog";

// ─── GET /api/users/[id]/permissions ─────────────────────────────────────────
// Retorna { stored, effective }: els registres guardats i el nivell efectiu.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { id } = await params;

  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

  const [storedRows, effective] = await Promise.all([
    prisma.userPermission.findMany({ where: { userId: id }, select: { key: true, level: true } }),
    getEffectivePermissions(id, user.role),
  ]);

  return Response.json({
    stored: Object.fromEntries(storedRows.map((p) => [p.key, p.level])),
    effective,
    isAdmin: esAdminOMaster(user.role),
  });
}

// ─── PUT /api/users/[id]/permissions ─────────────────────────────────────────
// Cos acceptat:
//   { permissions: { [key]: "NONE" | "VIEW" | "EDIT" } }  → upsert massiu
//   { copyFromUserId: string }                            → copia d'un altre usuari
//   { reset: true }                                       → valors per defecte
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { id } = await params;

  if (id === session.user.id) {
    return errorResponse("No pots modificar els teus propis permisos", "FORBIDDEN", 403);
  }

  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

  if (esAdminOMaster(user.role)) {
    return errorResponse("Els admins sempre tenen accés total", "FORBIDDEN", 403);
  }

  let body: {
    permissions?: Record<string, string>;
    copyFromUserId?: string;
    reset?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  let action: string;

  if (body.reset === true) {
    await resetUserPermissions(id);
    action = "reset";
  } else if (typeof body.copyFromUserId === "string") {
    const source = await prisma.user.findUnique({
      where: { id: body.copyFromUserId },
      select: { id: true, role: true },
    });
    if (!source) return errorResponse("Usuari d'origen no trobat", "NOT_FOUND", 404);
    if (esAdminOMaster(source.role)) {
      return errorResponse("No es poden copiar permisos d'un admin", "VALIDATION_ERROR", 400);
    }
    await copyUserPermissions(source.id, id);
    action = "copy";
  } else if (body.permissions && typeof body.permissions === "object") {
    const entries = Object.entries(body.permissions);
    if (entries.length === 0) {
      return errorResponse("Cap permís a actualitzar", "VALIDATION_ERROR", 400);
    }
    const validated: Record<string, PermLevel> = {};
    for (const [key, level] of entries) {
      if (!isValidPermissionKey(key)) {
        return errorResponse(`Funcionalitat desconeguda: ${key}`, "VALIDATION_ERROR", 400);
      }
      if (!isValidLevelForKey(key, level as PermLevel)) {
        return errorResponse(`Nivell invàlid per a ${key}: ${level}`, "VALIDATION_ERROR", 400);
      }
      validated[key] = level as PermLevel;
    }
    await setUserPermissions(id, validated);
    action = "update";
  } else {
    return errorResponse(
      "Cal indicar 'permissions', 'copyFromUserId' o 'reset'",
      "VALIDATION_ERROR",
      400
    );
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "USER_PERMISSIONS_UPDATE",
    resource: "UserPermission",
    resourceId: id,
    details: { targetUserId: id, action, ...body },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  const effective = await getEffectivePermissions(id, user.role);
  return Response.json({ success: true, effective });
}
