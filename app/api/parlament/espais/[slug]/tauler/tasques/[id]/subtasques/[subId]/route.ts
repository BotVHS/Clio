import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament, campsCanviats } from "@/lib/parlament-espai-audit";
import { carregaTasca, filtraMembres } from "@/lib/parlament-espai-tauler-db";

type Params = { params: { slug: string; id: string; subId: string } };

const schema = z.object({
  titol: z.string().trim().min(1).max(300).optional(),
  feta: z.boolean().optional(),
  assignatId: z.string().max(64).optional().nullable(),
  ordre: z.number().finite().optional(),
});

async function loadSub(espaiId: string, tascaId: string, subId: string) {
  return prisma.parlamentSubtasca.findFirst({ where: { id: subId, tascaId, tasca: { espaiId } }, select: { id: true } });
}

/** PATCH — marca/desmarca, reanomena, assigna o reordena una subtasca. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "tauler.editar");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;

  const sub = await loadSub(espaiId, params.id, params.subId);
  if (!sub) return errorResponse("Subtasca no trobada", "NOT_FOUND", 404);

  let assignatId: string | null | undefined = undefined;
  if (b.assignatId !== undefined) {
    assignatId = b.assignatId ? ((await filtraMembres(espaiId, [b.assignatId]))[0] ?? null) : null;
  }

  await prisma.parlamentSubtasca.update({
    where: { id: sub.id },
    data: {
      ...(b.titol !== undefined && { titol: b.titol }),
      ...(b.feta !== undefined && { feta: b.feta }),
      ...(b.ordre !== undefined && { ordre: b.ordre }),
      ...(assignatId !== undefined && { assignatId }),
    },
  });
  await auditParlament(perm, req, {
    action: "PARLAMENT_SUBTASCA_UPDATE", resource: "ParlamentSubtasca", resourceId: sub.id,
    details: { tascaId: params.id, camps: campsCanviats(b), ...(b.feta !== undefined && { feta: b.feta }) },
  });
  return NextResponse.json(await carregaTasca(espaiId, params.id));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "tauler.esborrar");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const sub = await loadSub(espaiId, params.id, params.subId);
  if (!sub) return errorResponse("Subtasca no trobada", "NOT_FOUND", 404);
  await prisma.parlamentSubtasca.delete({ where: { id: sub.id } });
  await auditParlament(perm, req, {
    action: "PARLAMENT_SUBTASCA_DELETE", resource: "ParlamentSubtasca", resourceId: sub.id,
    details: { tascaId: params.id },
  });
  return NextResponse.json(await carregaTasca(espaiId, params.id));
}
