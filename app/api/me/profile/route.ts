import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── PUT /api/me/profile ──────────────────────────────────────────────────────
// Autoservei: l'usuari només pot editar el seu propi nom. L'email no és editable
// des d'aquí (identificador d'inici de sessió) — només un admin el pot canviar.
export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  if (!name) return errorResponse("El nom no pot estar buit", "VALIDATION_ERROR", 400);

  await prisma.user.update({ where: { id: session.user.id }, data: { name } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "USER_PROFILE_UPDATE",
    resource: "User",
    resourceId: session.user.id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ name });
}
