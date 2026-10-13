import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { BACKUP_NAME_RE, getRestoreJob, resolveBackup, startRestoreJob } from "@/lib/backup";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/admin/backup/restore ────────────────────────────────────────────
// Importa un backup a la base de dades en ús. Substitueix TOTES les dades, per
// això només ho pot fer un administrador (no n'hi ha prou amb admin.sistema) i
// cal confirmar-ho escrivint "RESTAURAR". Corre en segon pla: l'estat es consulta
// a GET /api/admin/backup/status (restoreJob).
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("Només un administrador pot restaurar backups", "FORBIDDEN", 403);

  const body = await req.json().catch(() => null) as { name?: unknown; confirm?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name : "";
  if (!BACKUP_NAME_RE.test(name)) return errorResponse("Nom de backup no vàlid", "VALIDATION_ERROR", 400);
  if (body?.confirm !== "RESTAURAR") return errorResponse("Cal confirmar escrivint RESTAURAR", "VALIDATION_ERROR", 400);
  if (!(await resolveBackup(name))) return errorResponse("Backup no trobat", "NOT_FOUND", 404);

  const user = { id: session.user.id, email: session.user.email };
  const ipAddress = getClientIp(req);
  const userAgent = getUserAgent(req);

  const started = startRestoreJob(name, async (job) => {
    // Després de restaurar, l'AuditLog és el del backup: aquesta entrada hi queda afegida
    await audit({
      userId: user.id, userEmail: user.email, action: "BACKUP_RESTORED", resource: "Backup",
      details: { name, safetyBackup: job.safetyBackup, error: job.error, startedAt: job.startedAt },
      outcome: job.state === "done" ? "SUCCESS" : "ERROR",
      severity: "CRITICAL", ipAddress, userAgent,
    });
  });
  if (!started) return errorResponse("Ja hi ha una restauració en curs", "CONFLICT", 409);

  return NextResponse.json({ restoreJob: getRestoreJob() }, { status: 202 });
}
