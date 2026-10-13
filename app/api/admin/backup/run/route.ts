import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { hasPermission } from "@/lib/permissions";
import { runBackup, verifyBackup, promoteMonthlyIfDue, pruneOldBackups } from "@/lib/backup";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── POST /api/admin/backup/run ────────────────────────────────────────────────
// Executa un backup manual immediat (a més del cron nocturn de les 02:30).
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) {
    return errorResponse("Accés denegat", "FORBIDDEN", 403);
  }

  const result = await runBackup();
  if (!result.ok) {
    await audit({
      userId: session.user.id, userEmail: session.user.email, action: "BACKUP_CREATED",
      resource: "Backup", details: { error: result.error, manual: true },
      outcome: "ERROR", severity: "CRITICAL", ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    }).catch(() => null);
    return errorResponse(result.error || "Error fent el backup", "BACKUP_FAILED", 500);
  }

  const verification = await verifyBackup(result.filePath!);
  // Una còpia mensual (només de backups verificats) + purga: 7 dies de diaris i 1 mes de mensual
  const monthly = verification.ok ? await promoteMonthlyIfDue(result.filePath!).catch(() => null) : null;
  const prunedCount = await pruneOldBackups().catch(() => 0);

  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "BACKUP_CREATED",
    resource: "Backup",
    details: {
      filePath: result.filePath, sizeBytes: result.sizeBytes, durationMs: result.durationMs,
      verified: verification.ok, tableCount: verification.tableCount, verifyError: verification.error,
      mirrored: result.mirrored, mirrorErrors: result.mirrorErrors, monthly,
      prunedCount, manual: true,
    },
    outcome: verification.ok ? "SUCCESS" : "FAILURE",
    severity: verification.ok ? "INFO" : "CRITICAL",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  }).catch(() => null);

  return NextResponse.json({
    sizeBytes: result.sizeBytes, durationMs: result.durationMs,
    verified: verification.ok, tableCount: verification.tableCount, prunedCount,
  });
}
