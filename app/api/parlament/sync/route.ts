import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { getParlamentPersons } from "@/lib/parlament";
import { runSyncJob } from "@/lib/sync-job";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user)
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT")))
    return errorResponse("Accés denegat", "FORBIDDEN", 403);

  const sp = new URL(req.url).searchParams;
  const personIdFilter = sp.get("personId") ?? undefined;

  if (personIdFilter) {
    const persons = await getParlamentPersons();
    if (!persons.find((p) => p.id === personIdFilter)) {
      return errorResponse("Persona no trobada", "NOT_FOUND", 404);
    }
  }

  const results = await runSyncJob(personIdFilter);
  const hasErrors = results.some((r) => r.errors > 0);
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "PARLAMENT_SYNC", resource: "Intervencio",
    details: {
      personId: personIdFilter ?? "all",
      created: results.reduce((a, r) => a + r.created, 0),
      updated: results.reduce((a, r) => a + r.updated, 0),
      errors: results.reduce((a, r) => a + r.errors, 0),
    },
    outcome: hasErrors ? "FAILURE" : "SUCCESS", severity: hasErrors ? "WARN" : "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(results, { status: hasErrors ? 207 : 200 });
}
