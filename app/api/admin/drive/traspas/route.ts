// POST /api/admin/drive/traspas
//   { fromUserId, toUserId, nodeIds?: string[], shares?: "reassign"|"delete"|"keep",
//     revocarEnllacosPublics?: boolean, carpeta?: boolean } → TransferResult
// Traspassa la propietat del Drive d'un usuari (típicament desactivat) a un altre.
// Requereix admin.usuaris EDIT; un delegat no pot tocar comptes d'administrador.
import { esAdminOMaster } from "@/lib/roles";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { logger } from "@/lib/logger";
import { HandoverError, transferOwnership } from "@/lib/drive-handover";
import { parseSharesMode } from "@/lib/drive-handover-core";

export async function POST(req: NextRequest) {
  const perm = await checkPermission("admin.usuaris", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`admin:drive:traspas:${session.user.id}`, 10, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  let body: Record<string, unknown>;
  try { body = (await req.json()) ?? {}; } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const fromUserId = typeof body.fromUserId === "string" ? body.fromUserId.slice(0, 64) : "";
  const toUserId = typeof body.toUserId === "string" ? body.toUserId.slice(0, 64) : "";
  if (!fromUserId || !toUserId) return errorResponse("Cal indicar origen i destí", "VALIDATION_ERROR", 400);
  let nodeIds: string[] | undefined;
  if (body.nodeIds !== undefined && body.nodeIds !== null) {
    if (!Array.isArray(body.nodeIds) || body.nodeIds.some((x) => typeof x !== "string" || x.length > 64)) {
      return errorResponse("nodeIds invàlid", "VALIDATION_ERROR", 400);
    }
    nodeIds = body.nodeIds as string[];
  }

  if (session.user.role !== "ADMIN") {
    const targets = await prisma.user.findMany({ where: { id: { in: [fromUserId, toUserId] } }, select: { role: true } });
    if (targets.some((t) => esAdminOMaster(t.role))) {
      return errorResponse("No pots traspassar el Drive d'un compte d'administrador", "FORBIDDEN", 403);
    }
  }

  const ip = getClientIp(req);
  const ua = getUserAgent(req);
  try {
    const result = await transferOwnership(fromUserId, toUserId, {
      nodeIds,
      shares: parseSharesMode(body.shares, nodeIds ? "keep" : "reassign"),
      revocarEnllacosPublics: body.revocarEnllacosPublics === true,
      carpeta: body.carpeta !== false,
      actor: { id: session.user.id, email: session.user.email },
      ipAddress: ip,
      userAgent: ua,
    });
    return Response.json(result);
  } catch (err) {
    if (err instanceof HandoverError) {
      const status = err.code === "NOT_FOUND" ? 404 : err.code === "CONFLICT" ? 409 : 400;
      return errorResponse(err.message, err.code, status);
    }
    logger.error({ err: String(err) }, "[drive-traspas] Error traspassant la propietat");
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "DRIVE_OWNER_TRANSFER", resource: "User", resourceId: fromUserId,
      details: { toUserId }, outcome: "ERROR", severity: "ERROR", ipAddress: ip, userAgent: ua,
    });
    return errorResponse("Error traspassant la propietat", "TRANSFER_ERROR", 500);
  }
}
