import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { getAllModulePermissions, setModuleVisibility } from "@/lib/module-permissions";
import { isValidModuleKey } from "@/lib/modules";
import { prisma } from "@/lib/prisma";

// ─── GET /api/users/[id]/modules ─────────────────────────────────────────────
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { id } = await params;

  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

  const permissions = await getAllModulePermissions(id);
  return Response.json(permissions);
}

// ─── PUT /api/users/[id]/modules ─────────────────────────────────────────────
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { id } = await params;

  // Admin no pot restringir-se a si mateix
  if (id === session.user.id) {
    return errorResponse("No pots modificar els teus propis permisos", "FORBIDDEN", 403);
  }

  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

  // No té sentit restringir un admin (té accés total per rol)
  if (user.role === "ADMIN") {
    return errorResponse("Els admins sempre tenen accés a tots els mòduls", "FORBIDDEN", 403);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const { module, visible } = body as { module?: string; visible?: boolean };

  if (!module || typeof visible !== "boolean") {
    return errorResponse("Cal indicar 'module' (string) i 'visible' (boolean)", "VALIDATION_ERROR", 400);
  }

  if (!isValidModuleKey(module)) {
    return errorResponse(`Mòdul desconegut: ${module}`, "VALIDATION_ERROR", 400);
  }

  await setModuleVisibility(id, module, visible);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "MODULE_PERMISSION_UPDATE",
    resource: "UserModulePermission",
    resourceId: id,
    details: { targetUserId: id, module, visible },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true, module, visible });
}
