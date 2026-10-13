import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { hasPermission } from "@/lib/permissions";
import { listBackups } from "@/lib/backup";

export const dynamic = "force-dynamic";

// ─── GET /api/admin/backup/list ────────────────────────────────────────────────
// Backups disponibles per restaurar (BACKUP_DIR + miralls, p. ex. el disc USB).
export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "VIEW"))) {
    return errorResponse("Accés denegat", "FORBIDDEN", 403);
  }

  const backups = await listBackups();
  // Els directoris són rutes del servidor: només n'exposem la quantitat
  return NextResponse.json({
    backups: backups.map(({ locations, ...b }) => ({ ...b, copies: locations.length })),
  });
}
