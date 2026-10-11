import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { encuarRender, posicionsCua } from "@/lib/altaveu/cua";
import { requireExport, resumExport } from "@/lib/altaveu/render/exportacions";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/**
 * POST /api/altaveu/exportacions/[id]/reintentar — torna a encuar una
 * exportació en ERROR o CANCELLAT amb la mateixa edició (EDIT). Per
 * renderitzar l'edició actual, crea'n una de nova (POST /projectes/[id]/exportacions).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireExport(params.id, "EDIT");
  if (!r.ok) return r.response;
  const e = r.exp;
  if (e.estat !== "ERROR" && e.estat !== "CANCELLAT") return errorResponse("Només es poden reintentar les exportacions fallides o cancel·lades", "CONFLICT", 409);
  const exp = await prisma.videoExport.update({
    where: { id: e.id },
    data: { estat: "PENDENT", progres: 0, fase: "A la cua", error: null, intents: { increment: 1 } },
    include: { autor: { select: { id: true, name: true } } },
  });
  await encuarRender(exp.id, exp.intents);
  await audit(auditAltaveuParams(r.session, req, { action: "ALTAVEU_EXPORT_RETRY", resource: "VideoExport", resourceId: e.id, espaiId: r.projecte.espaiMunicipalId, details: { projecteId: e.projecteId, format: e.format, intent: exp.intents } }));
  return NextResponse.json({ exportacio: resumExport(exp, r.projecte, await posicionsCua()) }, { status: 202 });
}
