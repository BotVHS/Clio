// PUT    /api/admin/grups/[id] — actualitza nom/descripcio/color
// DELETE /api/admin/grups/[id] — elimina el grup
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.grups", "EDIT"))) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  const { id } = await params;
  let body: { nom?: string; descripcio?: string; color?: string };
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const grup = await prisma.grup.update({
    where: { id },
    data: {
      ...(body.nom?.trim() ? { nom: body.nom.trim() } : {}),
      ...(body.descripcio !== undefined ? { descripcio: body.descripcio?.trim() || null } : {}),
      ...(body.color !== undefined ? { color: body.color || null } : {}),
    },
    include: { _count: { select: { membres: true } }, membres: { include: { user: { select: { id: true, name: true, email: true } } } } },
  });

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GRUP_UPDATE", resource: "Grup", resourceId: id,
    details: { fields: Object.keys(body) }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return Response.json(grup);
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.grups", "EDIT"))) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  const { id } = await params;
  await prisma.grup.delete({ where: { id } });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GRUP_DELETE", resource: "Grup", resourceId: id,
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json({ success: true });
}
