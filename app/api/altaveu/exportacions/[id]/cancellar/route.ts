import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { abortar, posicionsCua } from "@/lib/altaveu/cua";
import { requireExport, resumExport } from "@/lib/altaveu/render/exportacions";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/** POST /api/altaveu/exportacions/[id]/cancellar — atura una exportació pendent o en curs (EDIT). */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireExport(params.id, "EDIT");
  if (!r.ok) return r.response;
  const u = await prisma.videoExport.updateMany({ where: { id: r.exp.id, estat: { in: ["PENDENT", "RENDERITZANT"] } }, data: { estat: "CANCELLAT", fase: null } });
  if (!u.count) return errorResponse("Aquesta exportació ja no està en curs", "CONFLICT", 409);
  abortar(r.exp.id);
  await audit(auditAltaveuParams(r.session, req, { action: "ALTAVEU_EXPORT_CANCEL", resource: "VideoExport", resourceId: r.exp.id, espaiId: r.projecte.espaiMunicipalId, details: { projecteId: r.exp.projecteId, format: r.exp.format } }));
  const exp = await prisma.videoExport.findUniqueOrThrow({ where: { id: r.exp.id }, include: { autor: { select: { id: true, name: true } } } });
  return NextResponse.json({ exportacio: resumExport(exp, r.projecte, await posicionsCua()) });
}
