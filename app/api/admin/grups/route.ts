// GET  /api/admin/grups        — llista tots els grups
// POST /api/admin/grups        — crea un grup nou
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.grups", "VIEW"))) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  const grups = await prisma.grup.findMany({
    orderBy: { nom: "asc" },
    include: {
      _count: { select: { membres: true } },
      membres: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  return Response.json(grups);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.grups", "EDIT"))) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  let body: { nom?: string; descripcio?: string; color?: string };
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  if (!body.nom?.trim()) return errorResponse("El nom és obligatori", "VALIDATION_ERROR", 400);

  const existing = await prisma.grup.findUnique({ where: { nom: body.nom.trim() } });
  if (existing) return errorResponse("Ja existeix un grup amb aquest nom", "CONFLICT", 409);

  const grup = await prisma.grup.create({
    data: {
      nom: body.nom.trim(),
      descripcio: body.descripcio?.trim() || null,
      color: body.color || null,
    },
    include: { _count: { select: { membres: true } }, membres: true },
  });

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GRUP_CREATE", resource: "Grup", resourceId: grup.id,
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return Response.json(grup, { status: 201 });
}
