// PATCH /api/admin/seguretat/alertes/[id] — { estat: "REVISADA" | "DESCARTADA" | "OBERTA" }
// Resol, descarta o reobre una alerta de seguretat. Només admins.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

const ESTATS = ["OBERTA", "REVISADA", "DESCARTADA"] as const;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("admin.sistema", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  if (session.user.role !== "ADMIN") return errorResponse("Només per a administradors", "FORBIDDEN", 403);

  const { id } = await params;
  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const estat = (body as { estat?: unknown })?.estat;
  if (typeof estat !== "string" || !(ESTATS as readonly string[]).includes(estat)) {
    return errorResponse("Estat invàlid", "VALIDATION_ERROR", 400);
  }

  const current = await prisma.alertaSeguretat.findUnique({ where: { id }, select: { estat: true, regla: true } });
  if (!current) return errorResponse("No trobada", "NOT_FOUND", 404);

  const reobrir = estat === "OBERTA";
  const updated = await prisma.alertaSeguretat.update({
    where: { id },
    data: {
      estat: estat as (typeof ESTATS)[number],
      resoltPerId: reobrir ? null : session.user.id,
      resoltAt: reobrir ? null : new Date(),
    },
    select: { id: true, estat: true, resoltAt: true },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "SECURITY_ALERT_RESOLVE",
    resource: "AlertaSeguretat",
    resourceId: id,
    details: { regla: current.regla, de: current.estat, a: estat },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ id: updated.id, estat: updated.estat, resoltAt: updated.resoltAt?.toISOString() ?? null });
}
