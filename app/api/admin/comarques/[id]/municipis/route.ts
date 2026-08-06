import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// POST /api/admin/comarques/[id]/municipis — afegir municipi a una comarca
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.comarques", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  try {
    const { id: comarcaId } = await params;
    const { nom } = await req.json();

    if (!nom || !nom.trim()) return errorResponse("El nom és obligatori", "VALIDATION_ERROR", 400);

    // Verifica que la comarca existeix
    const comarca = await prisma.comarca.findUnique({ where: { id: comarcaId } });
    if (!comarca) return errorResponse("Comarca no trobada", "NOT_FOUND", 404);

    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "MUNICIPI_CREATE", resource: "Municipi",
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    const municipi = await prisma.municipi.create({
      data: { nom: nom.trim(), comarcaId },
    });
    return NextResponse.json(municipi, { status: 201 });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return errorResponse("Aquest municipi ja existeix en aquesta comarca", "CONFLICT", 409);
    }
    return errorResponse("Error creant municipi", "CREATE_ERROR", 500);
  }
}
