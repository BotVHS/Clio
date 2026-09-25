// PUT /api/admin/drive/quota/[userId] — admin: canviar quota d'usuari
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { userId } = await params;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const limitGB = Number((body as { limitGB?: unknown })?.limitGB);
  // Number.isFinite evita NaN/Infinity (BigInt(NaN) llançava → 500); 0,5 GB ja no queda en 0 bytes
  if (!Number.isFinite(limitGB) || limitGB <= 0 || limitGB > 1_000_000) {
    return errorResponse("limitGB ha de ser un número positiu", "VALIDATION_ERROR", 400);
  }

  const limitBytes = BigInt(Math.round(limitGB * 1_073_741_824));

  const quota = await prisma.driveQuota.upsert({
    where: { userId },
    update: { limitBytes },
    create: { userId, limitBytes, usedBytes: BigInt(0) },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_QUOTA_UPDATE",
    resource: "DriveQuota",
    resourceId: userId,
    details: { limitGB, targetUserId: userId },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ limitBytes: quota.limitBytes.toString(), limitGB });
}
