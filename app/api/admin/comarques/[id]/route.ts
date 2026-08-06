import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { TerritoriJovent } from "@prisma/client";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

const VALID_TERRITORIS = ["BCN", "CENTRAL", "GIRONA", "TARRAGONA", "EBRE", "PONENT", "PIRINEU"] as const;

// DELETE /api/admin/comarques/[id] — delete comarca (cascades municipis)
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.comarques", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  try {
    const { id } = await params;
    await prisma.comarca.delete({ where: { id } });
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "COMARCA_DELETE", resource: "Comarca", resourceId: id,
      outcome: "SUCCESS", severity: "WARN",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return new NextResponse(null, { status: 204 });
  } catch {
    return errorResponse("Error eliminant comarca", "DELETE_ERROR", 500);
  }
}

// PATCH /api/admin/comarques/[id] — update comarca nom or territori
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.comarques", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  try {
    const { id } = await params;
    const body = await req.json();
    const data: { nom?: string; territori?: TerritoriJovent } = {};

    if (body.nom !== undefined) {
      if (!body.nom.trim()) return errorResponse("El nom no pot ser buit", "VALIDATION_ERROR", 400);
      data.nom = body.nom.trim();
    }
    if (body.territori !== undefined) {
      if (!VALID_TERRITORIS.includes(body.territori)) {
        return errorResponse(`Territori no vàlid: "${body.territori}"`, "VALIDATION_ERROR", 400);
      }
      data.territori = body.territori;
    }

    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "COMARCA_UPDATE", resource: "Comarca", resourceId: id,
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    const comarca = await prisma.comarca.update({
      where: { id },
      data,
      include: { municipis: { orderBy: { nom: "asc" } } },
    });
    return NextResponse.json(comarca);
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return errorResponse("Ja existeix una comarca amb aquest nom en aquest territori", "CONFLICT", 409);
    }
    return errorResponse("Error actualitzant comarca", "UPDATE_ERROR", 500);
  }
}
