import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi, campsCanviats } from "@/lib/municipi-audit";
import { carregaTasca, filtraMembres } from "@/lib/municipi-tauler-db";

type Params = { params: { slug: string; id: string; subId: string } };

const schema = z.object({
  titol: z.string().trim().min(1).max(300).optional(),
  feta: z.boolean().optional(),
  assignatId: z.string().max(64).optional().nullable(),
  ordre: z.number().finite().optional(),
});

async function loadSub(espaiId: string, tascaId: string, subId: string) {
  return prisma.municipiSubtasca.findFirst({ where: { id: subId, tascaId, tasca: { espaiId } }, select: { id: true } });
}

/** PATCH — marca/desmarca, reanomena, assigna o reordena una subtasca. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "EDIT");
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

  await prisma.municipiSubtasca.update({
    where: { id: sub.id },
    data: {
      ...(b.titol !== undefined && { titol: b.titol }),
      ...(b.feta !== undefined && { feta: b.feta }),
      ...(b.ordre !== undefined && { ordre: b.ordre }),
      ...(assignatId !== undefined && { assignatId }),
    },
  });
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_SUBTASCA_UPDATE", resource: "MunicipiSubtasca", resourceId: sub.id,
    details: { tascaId: params.id, camps: campsCanviats(b), ...(b.feta !== undefined && { feta: b.feta }) },
  });
  return NextResponse.json(await carregaTasca(espaiId, params.id, canMunicipi(perm.access, "decrets", "VIEW")));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const sub = await loadSub(espaiId, params.id, params.subId);
  if (!sub) return errorResponse("Subtasca no trobada", "NOT_FOUND", 404);
  await prisma.municipiSubtasca.delete({ where: { id: sub.id } });
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_SUBTASCA_DELETE", resource: "MunicipiSubtasca", resourceId: sub.id,
    details: { tascaId: params.id },
  });
  return NextResponse.json(await carregaTasca(espaiId, params.id, canMunicipi(perm.access, "decrets", "VIEW")));
}
