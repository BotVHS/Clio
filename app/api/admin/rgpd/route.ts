// GET  /api/admin/rgpd — llista de sol·licituds RGPD
// POST /api/admin/rgpd — registra una sol·licitud { tipus, subjecte: {email?, dni?, nom?}, notes? }
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { normalizeSubjecte, SOLLICITUD_TIPUS, terminiDes, type SollicitudTipus } from "@/lib/gdpr-core";

export async function GET() {
  const perm = await checkPermission("admin.rgpd", "VIEW");
  if (!perm.ok) return perm.response;
  const rows = await prisma.sollicitudRgpd.findMany({ orderBy: { createdAt: "desc" }, take: 500 });
  return Response.json(rows, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("admin.rgpd", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  let body: { tipus?: unknown; subjecte?: unknown; notes?: unknown };
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  if (typeof body.tipus !== "string" || !SOLLICITUD_TIPUS.includes(body.tipus as SollicitudTipus)) {
    return errorResponse("Tipus invàlid", "VALIDATION_ERROR", 400);
  }
  const s = normalizeSubjecte(body.subjecte);
  if (!s.ok) return errorResponse(s.error, "VALIDATION_ERROR", 400);
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 2000) || null : null;

  const now = new Date();
  const row = await prisma.sollicitudRgpd.create({
    data: {
      tipus: body.tipus as SollicitudTipus,
      subjecte: s.value as unknown as Prisma.InputJsonValue,
      termini: terminiDes(now),
      notes,
      creatPerId: session.user.id,
    },
  });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GDPR_REQUEST_CREATE", resource: "SollicitudRgpd", resourceId: row.id,
    // Sense dades de l'interessat al registre d'auditoria
    details: { tipus: row.tipus, termini: row.termini.toISOString() },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json(row, { status: 201 });
}
