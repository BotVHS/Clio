// POST /api/drive/nodes/[id]/process-ia — (re)processar IA d'un fitxer
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { processNodeAsync } from "@/lib/drive-ia";
import { ocrQueue, PRIORITY_MANUAL } from "@/lib/queue";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive-process-ia:${session.user.id}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa sol·licituds de processament. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { eliminat: true, tipus: true },
  });

  if (!node || node.eliminat) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  // Regla única (lib/drive-access): propietari, admin, Espai Comú o compartició
  // d'ESCRIPTURA (també heretada). Sense cap accés → 404 (no es revela l'existència).
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  if (node.tipus !== "FITXER") return errorResponse("Només fitxers poden ser processats", "VALIDATION_ERROR", 400);
  if (!access.canEdit) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  // Encua el processament (prioritat alta — acció manual d'un admin/usuari).
  // Sense Redis configurat, cau al comportament anterior (fire-and-forget inline).
  if (ocrQueue) {
    await ocrQueue.add("process", { nodeId: id }, { priority: PRIORITY_MANUAL });
  } else {
    processNodeAsync(id).catch(() => null);
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_IA_PROCESS",
    resource: "DriveNode",
    resourceId: id,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true, message: "Processament iniciat" });
}
