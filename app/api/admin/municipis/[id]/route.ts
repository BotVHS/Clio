import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// DELETE /api/admin/municipis/[id] — eliminar municipi
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.comarques", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  try {
    const { id } = await params;
    await prisma.municipi.delete({ where: { id } });
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "MUNICIPI_DELETE", resource: "Municipi", resourceId: id,
      outcome: "SUCCESS", severity: "WARN",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return new NextResponse(null, { status: 204 });
  } catch {
    return errorResponse("Error eliminant municipi", "DELETE_ERROR", 500);
  }
}

// PATCH /api/admin/municipis/[id] — renombrar municipi
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.comarques", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  try {
    const { id } = await params;
    const { nom } = await req.json();
    if (!nom || !nom.trim()) return errorResponse("El nom és obligatori", "VALIDATION_ERROR", 400);

    const municipi = await prisma.municipi.update({ where: { id }, data: { nom: nom.trim() } });
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "MUNICIPI_UPDATE", resource: "Municipi", resourceId: id,
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return NextResponse.json(municipi);
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return errorResponse("Ja existeix un municipi amb aquest nom en aquesta comarca", "CONFLICT", 409);
    }
    return errorResponse("Error actualitzant municipi", "UPDATE_ERROR", 500);
  }
}
