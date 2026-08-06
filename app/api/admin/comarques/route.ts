import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

const VALID_TERRITORIS = ["BCN", "CENTRAL", "GIRONA", "TARRAGONA", "EBRE", "PONENT", "PIRINEU"] as const;

// GET /api/admin/comarques — list all comarques with municipis
export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.comarques", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  try {
    const comarques = await prisma.comarca.findMany({
      include: { municipis: { orderBy: { nom: "asc" } } },
      orderBy: [{ territori: "asc" }, { nom: "asc" }],
    });
    return NextResponse.json(comarques);
  } catch {
    return errorResponse("Error obtenint comarques", "FETCH_ERROR", 500);
  }
}

// POST /api/admin/comarques — create a comarca
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.comarques", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  try {
    const { nom, territori } = await req.json();
    if (!nom || !nom.trim()) return errorResponse("El nom és obligatori", "VALIDATION_ERROR", 400);
    if (!territori || !VALID_TERRITORIS.includes(territori)) {
      return errorResponse(`Territori no vàlid: "${territori}"`, "VALIDATION_ERROR", 400);
    }

    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "COMARCA_CREATE", resource: "Comarca",
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    const comarca = await prisma.comarca.create({
      data: { nom: nom.trim(), territori },
      include: { municipis: true },
    });
    return NextResponse.json(comarca, { status: 201 });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return errorResponse("Ja existeix una comarca amb aquest nom en aquest territori", "CONFLICT", 409);
    }
    return errorResponse("Error creant comarca", "CREATE_ERROR", 500);
  }
}
