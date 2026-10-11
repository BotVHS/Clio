import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { ID_RE } from "@/lib/altaveu/api";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { requireExport } from "@/lib/altaveu/render/exportacions";
import { SELECT_ENLLAC, enllacResum } from "@/lib/altaveu/colaboracio/servidor";

type Params = { params: { id: string; eid: string } };

export const dynamic = "force-dynamic";

/** DELETE /api/altaveu/exportacions/[id]/enllacos/[eid] — revoca l'enllaç (deixa de funcionar a l'instant). */
export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireExport(params.id, "EDIT");
  if (!r.ok) return r.response;
  if (!ID_RE.test(params.eid)) return errorResponse("Enllaç no trobat", "NOT_FOUND", 404);
  const e = await prisma.videoEnllacRevisio.findFirst({ where: { id: params.eid, exportId: r.exp.id }, select: SELECT_ENLLAC });
  if (!e) return errorResponse("Enllaç no trobat", "NOT_FOUND", 404);
  const row = e.revocatAt ? e : await prisma.videoEnllacRevisio.update({ where: { id: e.id }, data: { revocatAt: new Date() }, select: SELECT_ENLLAC });
  if (!e.revocatAt) {
    await audit(
      auditAltaveuParams(r.session, req, {
        action: "ALTAVEU_ENLLAC_REVISIO_REVOKE",
        resource: "VideoEnllacRevisio",
        resourceId: e.id,
        espaiId: r.projecte.espaiMunicipalId,
        details: { exportId: r.exp.id, projecteId: r.exp.projecteId },
      }),
    );
  }
  return NextResponse.json({ enllac: enllacResum(row) });
}
