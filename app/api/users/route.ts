import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { getEffectivePermissions } from "@/lib/permissions";
import { rolVisiblePer } from "@/lib/roles";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  // La llista d'usuaris és necessària per a les pestanyes delegables Usuaris, Grups i Alertes
  const effective =
    session.user.role === "ADMIN"
      ? null
      : await getEffectivePermissions(session.user.id, session.user.role);
  const canListUsers =
    session.user.role === "ADMIN" ||
    (effective !== null &&
      (effective["admin.usuaris"] !== "NONE" ||
        effective["admin.grups"] !== "NONE" ||
        effective["admin.alertes"] !== "NONE"));
  if (!canListUsers) {
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_LIST", resource: "User", outcome: "FAILURE", severity: "WARN", details: { reason: "FORBIDDEN" }, ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  try {
    // Els comptes exclusius de municipi es gestionen des de /admin/municipis
    const users = await prisma.user.findMany({
      where: { municipiOnly: false },
      select: {
        id: true, name: true, email: true, role: true, active: true, createdAt: true, mcpOnly: true,
        joventResponsable: { select: { rol: true, territori: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_LIST", resource: "User", outcome: "SUCCESS", severity: "INFO", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    // La categoria MASTER només la veuen els MASTER (als altres, es mostra com a ADMIN)
    const veuMaster = !!session.user.master;
    return NextResponse.json(users.map((u) => ({ ...u, role: rolVisiblePer(u.role, veuMaster) })));
  } catch (error) {
    logger.error({ error }, "Error fetching users");
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_LIST", resource: "User", outcome: "ERROR", severity: "ERROR", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("Error obtenint usuaris", "FETCH_ERROR", 500);
  }
}
