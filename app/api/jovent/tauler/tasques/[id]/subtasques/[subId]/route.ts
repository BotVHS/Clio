import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditJovent, requireJoventTaulerApi } from "@/lib/jovent-tauler-access";
import { campsCanviats } from "@/lib/parlament-espai-audit";
import { carregaTasca, filtraMembres } from "@/lib/jovent-tauler-db";

type Params = { params: { id: string; subId: string } };

const schema = z.object({
  titol: z.string().trim().min(1).max(300).optional(),
  feta: z.boolean().optional(),
  assignatId: z.string().max(64).optional().nullable(),
  ordre: z.number().finite().optional(),
});

async function loadSub(tascaId: string, subId: string) {
  return prisma.joventSubtasca.findFirst({ where: { id: subId, tascaId }, select: { id: true } });
}

/** PATCH — marca/desmarca, reanomena, assigna o reordena una subtasca. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireJoventTaulerApi("editar");
  if (!perm.ok) return perm.response;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;

  const sub = await loadSub(params.id, params.subId);
  if (!sub) return errorResponse("Subtasca no trobada", "NOT_FOUND", 404);

  let assignatId: string | null | undefined = undefined;
  if (b.assignatId !== undefined) {
    assignatId = b.assignatId ? ((await filtraMembres([b.assignatId]))[0] ?? null) : null;
  }

  await prisma.joventSubtasca.update({
    where: { id: sub.id },
    data: {
      ...(b.titol !== undefined && { titol: b.titol }),
      ...(b.feta !== undefined && { feta: b.feta }),
      ...(b.ordre !== undefined && { ordre: b.ordre }),
      ...(assignatId !== undefined && { assignatId }),
    },
  });
  await auditJovent(perm, req, {
    action: "JOVENT_SUBTASCA_UPDATE", resource: "JoventSubtasca", resourceId: sub.id,
    details: { tascaId: params.id, camps: campsCanviats(b), ...(b.feta !== undefined && { feta: b.feta }) },
  });
  return NextResponse.json(await carregaTasca(params.id));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireJoventTaulerApi("esborrar");
  if (!perm.ok) return perm.response;

  const sub = await loadSub(params.id, params.subId);
  if (!sub) return errorResponse("Subtasca no trobada", "NOT_FOUND", 404);
  await prisma.joventSubtasca.delete({ where: { id: sub.id } });
  await auditJovent(perm, req, {
    action: "JOVENT_SUBTASCA_DELETE", resource: "JoventSubtasca", resourceId: sub.id,
    details: { tascaId: params.id },
  });
  return NextResponse.json(await carregaTasca(params.id));
}
