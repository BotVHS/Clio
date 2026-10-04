import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { carregaTasca, filtraMembres } from "@/lib/municipi-tauler-db";

const schema = z.object({
  titol: z.string().trim().min(1).max(300),
  assignatId: z.string().max(64).optional().nullable(),
});

/** POST — afegeix una subtasca al final. Retorna el detall actualitzat de la targeta. */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);

  const tasca = await prisma.municipiTasca.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!tasca) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);
  if ((await prisma.municipiSubtasca.count({ where: { tascaId: tasca.id } })) >= 100) {
    return errorResponse("Màxim de 100 subtasques per targeta", "VALIDATION_ERROR", 400);
  }

  const [assignatId] = parsed.data.assignatId ? await filtraMembres(espaiId, [parsed.data.assignatId]) : [];
  const last = await prisma.municipiSubtasca.findFirst({ where: { tascaId: tasca.id }, orderBy: { ordre: "desc" }, select: { ordre: true } });
  const sub = await prisma.municipiSubtasca.create({
    data: { tascaId: tasca.id, titol: parsed.data.titol, assignatId: assignatId ?? null, ordre: (last?.ordre ?? 0) + 1000 },
    select: { id: true },
  });
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_SUBTASCA_CREATE", resource: "MunicipiSubtasca", resourceId: sub.id,
    details: { tascaId: tasca.id, assignat: !!assignatId },
  });
  return NextResponse.json(await carregaTasca(espaiId, tasca.id, canMunicipi(perm.access, "decrets", "VIEW")), { status: 201 });
}
