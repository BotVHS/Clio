// POST /api/drive/admin/encrypt — (només ADMIN) xifra en repòs els fitxers existents
// que ho requereixen per la seva etiqueta (CONFIDENCIAL/SECRET, o tots amb DRIVE_ENCRYPT_ALL=1).
// Cos opcional: { dryRun?: boolean, nodeId?: string (només aquest subarbre) }
// Sense dryRun, la feina corre en segon pla (resposta 202); el resultat queda a l'auditoria.
// Equivalent CLI: npx tsx scripts/drive-encrypt-existing.ts
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { encryptionAvailable } from "@/lib/drive-encryption-at-rest";
import { encryptPendingNodes } from "@/lib/drive-encryption-job";
import { logger } from "@/lib/logger";

let running = false;

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  if (session.user.role !== "ADMIN") return errorResponse("Només administradors", "FORBIDDEN", 403);

  const rl = checkRateLimit(`drive-encrypt-job:${session.user.id}`, 10, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa execucions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);
  if (!encryptionAvailable()) {
    return errorResponse("ENCRYPTION_KEY no està configurada al servidor", "PRECONDITION_FAILED", 412);
  }

  let body: { dryRun?: unknown; nodeId?: unknown } = {};
  try { body = await req.json(); } catch { /* cos opcional */ }
  const dryRun = body.dryRun === true;
  const rootIds = typeof body.nodeId === "string" && body.nodeId ? [body.nodeId] : undefined;

  const base = {
    userId: session.user.id, userEmail: session.user.email,
    action: "DRIVE_ENCRYPTION_JOB" as const, resource: "DriveNode", resourceId: rootIds?.[0] ?? null,
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  };

  if (dryRun) {
    const r = await encryptPendingNodes({ rootIds, dryRun: true });
    return Response.json({ dryRun: true, pendents: r.pending });
  }
  if (running) return errorResponse("Ja hi ha un xifratge en curs", "CONFLICT", 409);
  running = true;
  await audit({ ...base, details: { fase: "inici" }, outcome: "SUCCESS", severity: "WARN" });
  encryptPendingNodes({ rootIds })
    .then((r) => audit({ ...base, details: { fase: "final", ...r }, outcome: r.errors ? "FAILURE" : "SUCCESS", severity: "WARN" }))
    .catch((err) => logger.error({ err }, "[drive-encrypt] Error a la feina de xifratge"))
    .finally(() => { running = false; });
  return Response.json({ started: true }, { status: 202 });
}
