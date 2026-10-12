import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditJovent, requireJoventTaulerApi } from "@/lib/jovent-tauler-access";
import { carregaTasca, filtraMembres } from "@/lib/jovent-tauler-db";

const schema = z.object({
  titol: z.string().trim().min(1).max(300),
  assignatId: z.string().max(64).optional().nullable(),
});

/** POST — afegeix una subtasca al final. Retorna el detall actualitzat de la targeta. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await requireJoventTaulerApi("crear");
  if (!perm.ok) return perm.response;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);

  const tasca = await prisma.joventTasca.findFirst({ where: { id: params.id }, select: { id: true } });
  if (!tasca) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);
  if ((await prisma.joventSubtasca.count({ where: { tascaId: tasca.id } })) >= 100) {
    return errorResponse("Màxim de 100 subtasques per targeta", "VALIDATION_ERROR", 400);
  }

  const [assignatId] = parsed.data.assignatId ? await filtraMembres([parsed.data.assignatId]) : [];
  const last = await prisma.joventSubtasca.findFirst({ where: { tascaId: tasca.id }, orderBy: { ordre: "desc" }, select: { ordre: true } });
  const sub = await prisma.joventSubtasca.create({
    data: { tascaId: tasca.id, titol: parsed.data.titol, assignatId: assignatId ?? null, ordre: (last?.ordre ?? 0) + 1000 },
    select: { id: true },
  });
  await auditJovent(perm, req, {
    action: "JOVENT_SUBTASCA_CREATE", resource: "JoventSubtasca", resourceId: sub.id,
    details: { tascaId: tasca.id, assignat: !!assignatId },
  });
  return NextResponse.json(await carregaTasca(tasca.id), { status: 201 });
}
