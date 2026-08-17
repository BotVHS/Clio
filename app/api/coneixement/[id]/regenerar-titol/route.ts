import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { regenerarTitol } from "@/lib/document-coneixement";

// ─── POST /api/coneixement/[id]/regenerar-titol ──────────────────────────────
// Proposa (i desa) un títol millorat per al document via IA, a partir del
// text ja extret. Reemplaça directament el títol actual, com "Reprocessar"
// en altres mòduls (xarxes socials, decrets...).
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("coneixement", "EDIT");
  if (!perm.ok) return perm.response;

  const doc = await prisma.documentConeixement.findUnique({
    where: { id: params.id },
    select: { id: true, nom: true, contingut: true },
  });
  if (!doc) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!doc.contingut || !doc.contingut.trim()) {
    return errorResponse("Encara no hi ha text extret d'aquest document", "BAD_REQUEST", 400);
  }

  const titolProposat = await regenerarTitol(doc.nom, doc.contingut);

  if (!titolProposat) {
    await audit({
      userId: perm.session.user.id,
      userEmail: perm.session.user.email,
      action: "CONEIXEMENT_DOCUMENT_REGENERATE_TITOL",
      resource: "DocumentConeixement",
      resourceId: params.id,
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      outcome: "FAILURE",
      severity: "INFO",
    }).catch(() => null);
    return errorResponse("No s'ha pogut generar un títol nou. Torna-ho a provar.", "AI_ERROR", 502);
  }

  const updated = await prisma.documentConeixement.update({
    where: { id: params.id },
    data: { nom: titolProposat },
  });

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "CONEIXEMENT_DOCUMENT_REGENERATE_TITOL",
    resource: "DocumentConeixement",
    resourceId: params.id,
    details: { titolAnterior: doc.nom, titolNou: titolProposat },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ ...updated, mida: updated.mida.toString() });
}
