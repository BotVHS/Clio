import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditJovent, requireJoventTaulerApi } from "@/lib/jovent-tauler-access";
import { isDiaValid } from "@/lib/parlament-espai-tauler";

const dia = z.string().refine(isDiaValid);

const schema = z.object({
  nom: z.string().trim().max(120).optional(),
  objectiu: z.string().trim().max(1000).optional().nullable(),
  dataInici: dia.optional().nullable(),
  dataFi: dia.optional().nullable(),
});

/** POST /api/jovent/tauler/sprints — planifica un sprint nou. */
export async function POST(req: NextRequest) {
  const perm = await requireJoventTaulerApi("gestionar_sprints");
  if (!perm.ok) return perm.response;

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;
  if (b.dataInici && b.dataFi && b.dataFi < b.dataInici) {
    return errorResponse("La data de fi ha de ser posterior a la d'inici", "VALIDATION_ERROR", 400);
  }

  const n = await prisma.joventSprint.count();
  const sprint = await prisma.joventSprint.create({
    data: {
      nom: b.nom || `Sprint ${n + 1}`,
      objectiu: b.objectiu || null,
      dataInici: b.dataInici ? new Date(b.dataInici) : null,
      dataFi: b.dataFi ? new Date(b.dataFi) : null,
    },
  });

  await auditJovent(perm, req, {
    action: "JOVENT_SPRINT_CREATE", resource: "JoventSprint", resourceId: sprint.id,
    details: { nom: sprint.nom },
  });
  return NextResponse.json(sprint, { status: 201 });
}
