// PATCH /api/admin/rgpd/[id] — canvia l'estat i/o les notes d'una sol·licitud
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { SOLLICITUD_ESTATS, type SollicitudEstat } from "@/lib/gdpr-core";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("admin.rgpd", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  let body: { estat?: unknown; notes?: unknown };
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const data: { estat?: SollicitudEstat; notes?: string | null } = {};
  if (body.estat !== undefined) {
    if (typeof body.estat !== "string" || !SOLLICITUD_ESTATS.includes(body.estat as SollicitudEstat)) {
      return errorResponse("Estat invàlid", "VALIDATION_ERROR", 400);
    }
    data.estat = body.estat as SollicitudEstat;
  }
  if (body.notes !== undefined) {
    data.notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 2000) || null : null;
  }
  if (!Object.keys(data).length) return errorResponse("Res a actualitzar", "VALIDATION_ERROR", 400);

  const existing = await prisma.sollicitudRgpd.findUnique({ where: { id }, select: { estat: true } });
  if (!existing) return errorResponse("No trobada", "NOT_FOUND", 404);
  const row = await prisma.sollicitudRgpd.update({ where: { id }, data });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GDPR_REQUEST_UPDATE", resource: "SollicitudRgpd", resourceId: id,
    details: { estatAnterior: existing.estat, estat: row.estat, notesCanviades: body.notes !== undefined },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json(row);
}
