import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { ID_RE, type MembresResponse } from "@/lib/altaveu/api";
import { potCompartir, requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams, candidatValid } from "@/lib/altaveu/db";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

async function llista(projecteId: string): Promise<MembresResponse> {
  const rows = await prisma.videoProjecteMembre.findMany({ where: { projecteId }, select: { userId: true, rol: true, user: { select: { name: true } } }, orderBy: { createdAt: "asc" } });
  return { membres: rows.map((m) => ({ userId: m.userId, name: m.user.name ?? "", rol: m.rol === "LECTOR" ? "LECTOR" : "EDITOR" })) };
}

/** GET /api/altaveu/projectes/[id]/membres */
export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  return NextResponse.json(await llista(r.projecte.id));
}

const putSchema = z.object({
  membres: z.array(z.object({ userId: z.string().regex(ID_RE), rol: z.enum(["EDITOR", "LECTOR"]) })).max(100),
});

/**
 * PUT /api/altaveu/projectes/[id]/membres — substitueix la llista (només el
 * propietari). Amb àmbit, només membres de l'espai amb `altaveu ≥ VIEW` (§3.5, regla 4).
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const { ctx, session, projecte } = r;
  if (!potCompartir(ctx, projecte)) return errorResponse("Només el propietari pot compartir el projecte", "FORBIDDEN", 403);
  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const nous = new Map(parsed.data.membres.filter((m) => m.userId !== projecte.propietariId).map((m) => [m.userId, m.rol]));

  const abans = new Map(projecte.membres.map((m) => [m.userId, m.rol]));
  const afegits = Array.from(nous.keys()).filter((u) => !abans.has(u));
  for (const u of afegits) {
    if (!(await candidatValid(projecte.espaiMunicipalId, u))) return errorResponse("No es pot compartir amb aquest usuari", "VALIDATION_ERROR", 422);
  }
  const trets = Array.from(abans.keys()).filter((u) => !nous.has(u));
  const canviats = Array.from(nous.entries()).filter(([u, rol]) => abans.has(u) && abans.get(u) !== rol);

  await prisma.$transaction([
    prisma.videoProjecteMembre.deleteMany({ where: { projecteId: projecte.id, userId: { in: trets } } }),
    ...canviats.map(([userId, rol]) => prisma.videoProjecteMembre.update({ where: { projecteId_userId: { projecteId: projecte.id, userId } }, data: { rol } })),
    prisma.videoProjecteMembre.createMany({ data: afegits.map((userId) => ({ projecteId: projecte.id, userId, rol: nous.get(userId)!, afegitPerId: session.user.id })), skipDuplicates: true }),
  ]);
  if (afegits.length || trets.length || canviats.length) {
    await audit(
      auditAltaveuParams(session, req, {
        action: "ALTAVEU_PROJECTE_MEMBRES_UPDATE",
        resource: "VideoProjecte",
        resourceId: projecte.id,
        espaiId: projecte.espaiMunicipalId,
        details: { afegits: afegits.length, trets: trets.length, canviats: canviats.length, total: nous.size },
      }),
    );
  }
  return NextResponse.json(await llista(projecte.id));
}
