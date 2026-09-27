// POST /api/admin/rgpd/[id]/pla-supressio — genera un pla de supressió
// REVISABLE (art. 17). No s'elimina res automàticament.
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { buildPlaSupressio, normalizeSubjecte } from "@/lib/gdpr-core";
import { exportSubject, resumExport, toDadesSubjecte } from "@/lib/gdpr";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("admin.rgpd", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`rgpd-pla:${session.user.id}`, 20, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa sol·licituds. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const sol = await prisma.sollicitudRgpd.findUnique({ where: { id } });
  if (!sol) return errorResponse("No trobada", "NOT_FOUND", 404);
  const s = normalizeSubjecte(sol.subjecte);
  if (!s.ok) return errorResponse(s.error, "VALIDATION_ERROR", 400);

  const data = await exportSubject(s.value);
  const pla = buildPlaSupressio(toDadesSubjecte(data));
  const resum = resumExport(data);
  const prev = (sol.resultat && typeof sol.resultat === "object" ? sol.resultat : {}) as Record<string, unknown>;
  await prisma.sollicitudRgpd.update({
    where: { id },
    data: {
      resultat: { ...prev, plaSupressio: { generatAt: new Date().toISOString(), passos: pla.length, resum } } as Prisma.InputJsonValue,
      ...(sol.estat === "PENDENT" ? { estat: "EN_CURS" as const } : {}),
    },
  });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GDPR_ERASURE_PLAN", resource: "SollicitudRgpd", resourceId: id,
    details: { passos: pla.length, ...resum },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json({ pla, resum });
}
