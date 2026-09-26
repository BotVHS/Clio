// GET /api/admin/rgpd/[id]/export — ZIP amb totes les dades de l'interessat
// (dret d'accés). Es genera sota demanda i no es desa; a la sol·licitud només
// se'n guarda el resum (recomptes).
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { normalizeSubjecte } from "@/lib/gdpr-core";
import { buildSubjectZip, exportSubject, resumExport } from "@/lib/gdpr";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("admin.rgpd", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`rgpd-export:${session.user.id}`, 10, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa exportacions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const sol = await prisma.sollicitudRgpd.findUnique({ where: { id } });
  if (!sol) return errorResponse("No trobada", "NOT_FOUND", 404);
  const s = normalizeSubjecte(sol.subjecte);
  if (!s.ok) return errorResponse(s.error, "VALIDATION_ERROR", 400);

  try {
    const data = await exportSubject(s.value);
    const zip = await buildSubjectZip(data, id);
    const resum = resumExport(data);
    const prev = (sol.resultat && typeof sol.resultat === "object" ? sol.resultat : {}) as Record<string, unknown>;
    await prisma.sollicitudRgpd.update({
      where: { id },
      data: {
        resultat: { ...prev, exportacio: resum } as Prisma.InputJsonValue,
        ...(sol.estat === "PENDENT" ? { estat: "EN_CURS" as const } : {}),
      },
    });
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "GDPR_REQUEST_EXPORT", resource: "SollicitudRgpd", resourceId: id,
      details: { ...resum, bytes: zip.length },
      outcome: "SUCCESS", severity: "CRITICAL",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return new Response(new Uint8Array(zip), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="rgpd-${id}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logger.error({ err, id }, "[rgpd] Error exportant dades");
    return errorResponse("No s'ha pogut generar l'exportació", "INTERNAL_SERVER_ERROR", 500);
  }
}
