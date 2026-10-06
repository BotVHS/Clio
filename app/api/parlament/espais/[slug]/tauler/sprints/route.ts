import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { isDiaValid } from "@/lib/parlament-espai-tauler";

const dia = z.string().refine(isDiaValid);

const schema = z.object({
  nom: z.string().trim().max(120).optional(),
  objectiu: z.string().trim().max(1000).optional().nullable(),
  dataInici: dia.optional().nullable(),
  dataFi: dia.optional().nullable(),
});

/** POST /api/parlament/espais/[slug]/tauler/sprints — planifica un sprint nou. */
export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireParlamentApi(params.slug, "tauler.gestionar_sprints");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;
  if (b.dataInici && b.dataFi && b.dataFi < b.dataInici) {
    return errorResponse("La data de fi ha de ser posterior a la d'inici", "VALIDATION_ERROR", 400);
  }

  const n = await prisma.parlamentSprint.count({ where: { espaiId } });
  const sprint = await prisma.parlamentSprint.create({
    data: {
      espaiId,
      nom: b.nom || `Sprint ${n + 1}`,
      objectiu: b.objectiu || null,
      dataInici: b.dataInici ? new Date(b.dataInici) : null,
      dataFi: b.dataFi ? new Date(b.dataFi) : null,
    },
  });

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "PARLAMENT_SPRINT_CREATE", resource: "ParlamentSprint", resourceId: sprint.id,
    details: { espaiId, nom: sprint.nom },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(sprint, { status: 201 });
}
