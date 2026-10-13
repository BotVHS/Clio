import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { hasPermission } from "@/lib/permissions";
import { getRestoreJob } from "@/lib/backup";

export const dynamic = "force-dynamic";

// ─── GET /api/admin/backup/status ──────────────────────────────────────────────
// Últim backup i últim simulacre de restauració, a partir del registre d'auditoria
// (no hi ha taula pròpia — evita duplicar l'estat que ja queda a AuditLog), i
// l'estat de la restauració en curs, si n'hi ha (és en memòria).
export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "VIEW"))) {
    return errorResponse("Accés denegat", "FORBIDDEN", 403);
  }

  const [lastBackup, lastDrill] = await Promise.all([
    prisma.auditLog.findFirst({
      where: { action: "BACKUP_CREATED" },
      orderBy: { timestamp: "desc" },
      select: { timestamp: true, outcome: true, details: true },
    }),
    prisma.auditLog.findFirst({
      where: { action: "BACKUP_RESTORE_DRILL" },
      orderBy: { timestamp: "desc" },
      select: { timestamp: true, outcome: true, details: true },
    }),
  ]);

  return NextResponse.json({ lastBackup, lastDrill, restoreJob: getRestoreJob() });
}
